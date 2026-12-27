const express = require("express"),
  helmet = require("helmet"),
  { rateLimit } = require("express-rate-limit"),
  { MongoClient } = require("mongodb"),
  { OAuth2Client } = require("google-auth-library"),
  mail = require("nodemailer"),
  crypto = require("node:crypto"),
  path = require("node:path");
const app = express(),
  env = process.env,
  port = Number(env.PORT || 3000),
  origin = new URL(env.APP_URL || "http://localhost:" + port).origin,
  prod = env.NODE_ENV === "production";
const google = new OAuth2Client(env.GOOGLE_CLIENT_ID),
  token = () => crypto.randomBytes(32).toString("hex"),
  hash = (x) => crypto.createHash("sha256").update(x).digest("hex");
const derive = require("node:util").promisify(crypto.scrypt);
async function passwordKey(pass, salt = token()) {
  return (
    salt +
    ":" +
    (await derive(pass, salt, 64, { N: 32768, maxmem: 67108864 })).toString(
      "hex",
    )
  );
}
const smtp =
  env.SMTP_HOST &&
  mail.createTransport({
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT || 587),
    secure: env.SMTP_PORT === "465",
    requireTLS: true,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
  });
let users, client;
function check(ok, message = "Invalid request", status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
if (env.TRUST_PROXY === "1") app.set("trust proxy", 1);
app.use(
  helmet({
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
    contentSecurityPolicy: {
      directives: {
        "script-src": [
          "https://www.youtube.com",
          "https://s.ytimg.com",
          "'self'",
          "https://accounts.google.com",
        ],
        "frame-src": ["https://www.youtube.com", "https://accounts.google.com"],
        "connect-src": ["'self'", "https://accounts.google.com"],
        "style-src": [
          "'self'",
          "'unsafe-inline'",
          "https://accounts.google.com",
        ],
        "img-src": ["'self'", "https:", "data:"],
        "media-src": ["'self'", "https:", "blob:"],
        "upgrade-insecure-requests": prod ? [] : null,
      },
    },
  }),
);
app.use(express.static(path.join(__dirname, "public")));
app.get("/icons.svg", (q, r) =>
  r.sendFile(require.resolve("lucide-static/sprite.svg")),
);
app.get("/font.woff2", (q, r) =>
  r.sendFile(
    path.join(
      __dirname,
      "node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2",
    ),
  ),
);
app.use(
  "/api",
  require("cookie-parser")(),
  express.json({ limit: "256kb" }),
  (q, r, next) => {
    r.set("Cache-Control", "no-store");
    if (q.method !== "GET")
      check(
        q.is("application/json") &&
          (!q.headers.origin || q.headers.origin === origin),
        "Check APP_URL and reload.",
        403,
      );
    next();
  },
);
// Keep the Data API key on the server. Only return metadata and video IDs.
const youtubeKey = env.YOUTUBE_API_KEY?.trim();
const ytID = /^[A-Za-z0-9_-]{11}$/;
async function youtubeData(method, params) {
  const url = new URL("https://www.googleapis.com/youtube/v3/" + method);
  url.search = new URLSearchParams(params);
  const response = await fetch(url, {
    headers: { "X-Goog-Api-Key": youtubeKey },
    signal: AbortSignal.timeout(12000),
  }).catch(() => null);
  check(response, "Could not connect to YouTube. Try again shortly.", 502);
  const data = await response.json().catch(() => null);
  const reason = data?.error?.errors?.[0]?.reason || "";
  check(
    !/quota|limit/i.test(reason) && response.status !== 429,
    "YouTube request limit reached. Try later or use Jamendo.",
    429,
  );
  check(
    response.ok && Array.isArray(data?.items),
    "YouTube search failed. Check your API key, its restrictions and whether YouTube Data API v3 is enabled.",
    502,
  );
  return data;
}
function asVideo(t) {
  const id = typeof t.id === "string" ? t.id : t.id?.videoId;
  if (!ytID.test(id || "") || !t.snippet || t.status?.embeddable === false)
    return null;
  return {
    id: "y" + id,
    video: id,
    title: t.snippet.title,
    artist: t.snippet.channelTitle,
    genre: "Video",
    cover:
      t.snippet.thumbnails?.medium?.url ||
      "https://i.ytimg.com/vi/" + id + "/mqdefault.jpg",
    link: "https://www.youtube.com/watch?v=" + id,
  };
}
app.get(
  "/api/youtube",
  rateLimit({
    windowMs: 60000,
    limit: 20,
    handler: (q, r) =>
      r
        .status(429)
        .json({ error: "Too many requests. Wait a minute and try again." }),
  }),
  async (q, r) => {
    check(
      youtubeKey,
      "Add YOUTUBE_API_KEY to .env and restart the server.",
      503,
    );
    const { ids, search, page } = q.query;
    let data;
    if (ids !== undefined) {
      check(
        typeof ids === "string" &&
          ids.split(",").length <= 50 &&
          ids.split(",").every((id) => ytID.test(id)),
      );
      data = await youtubeData("videos", { part: "snippet,status", id: ids });
    } else {
      check(
        typeof search === "string" && search.trim() && search.length <= 120,
        "Enter a song or artist.",
      );
      check(
        page === undefined ||
          (typeof page === "string" && /^[a-zA-Z0-9_.=-]{1,512}$/.test(page)),
      );
      data = await youtubeData("search", {
        part: "snippet",
        type: "video",
        q: search.trim(),
        maxResults: 20,
        videoEmbeddable: "true",
        videoCategoryId: "10",
        videoSyndicated: "true",
        safeSearch: "moderate",
        ...(page ? { pageToken: page } : {}),
      });
    }
    r.json({
      items: data.items.map(asVideo).filter(Boolean),
      next: data.nextPageToken || "",
    });
  },
);
app.get(
  "/api/tracks",
  rateLimit({ windowMs: 60000, limit: 45 }),
  async (q, r) => {
    check(
      env.JAMENDO_CLIENT_ID,
      "Online search needs a Jamendo client ID.",
      503,
    );
    const params = new URLSearchParams({
      client_id: env.JAMENDO_CLIENT_ID,
      format: "json",
      limit: 30,
      audioformat: "mp31",
      audiodlformat: "mp32",
      order: "popularity_total",
      include: "musicinfo",
    });
    if (q.query.search)
      params.set("search", String(q.query.search).slice(0, 100));
    if (q.query.genre) params.set("tags", String(q.query.genre).slice(0, 30));
    if (q.query.ids) {
      check(/^\d+(,\d+){0,29}$/.test(q.query.ids));
      params.set("id", q.query.ids.split(",").join(" "));
    }
    const response = await fetch(
      "https://api.jamendo.com/v3.0/tracks/?" + params,
      { signal: AbortSignal.timeout(10000) },
    )
      .then((x) => x.json())
      .catch(() => null);
    check(
      response?.headers?.status === "success",
      "Jamendo unavailable. Check your connection and API key.",
      502,
    );
    const secure = (x) =>
      /^https?:\/\//.test(x) ? x.replace(/^http:/, "https:") : "";
    r.json(
      response.results
        .filter((t) => secure(t.audio))
        .map((t) => ({
          id: "j" + t.id,
          title: t.name,
          artist: t.artist_name,
          genre: t.musicinfo?.tags?.genres?.[0] || "Independent",
          duration: t.duration,
          cover: secure(t.image) || "/hero.webp",
          download:
            t.audiodownload_allowed === true ? secure(t.audiodownload) : "",
          src: secure(t.audio),
          link: "https://www.jamendo.com/track/" + Number(t.id),
          license: secure(t.license_ccurl),
        })),
    );
  },
);
const empty = () => ({ liked: [], lists: [], recent: [] });
const session = (q) => ({
  session: hash(q.cookies.sid || ""),
  expires: { $gt: new Date() },
});
const profile = (u) => (u ? { name: u.name, library: u.library } : null);
app.get("/api/me", async (q, r) =>
  r.json({
    accounts: !!users,
    google: users && env.GOOGLE_CLIENT_ID,
    online: !!env.JAMENDO_CLIENT_ID,
    youtube: !!youtubeKey,
    user: users ? profile(await users.findOne(session(q))) : null,
  }),
);
app.use("/api", (q, r, next) => {
  check(users, "Connect MongoDB to enable accounts.", 503);
  next();
});
app.put("/api/library", async (q, r) => {
  const { liked, lists, recent } = q.body;
  const ids = (a) =>
    Array.isArray(a) &&
    a.length <= 300 &&
    a.every(
      (i) =>
        typeof i === "string" &&
        /^([0-3]|j\d{1,14}|y[A-Za-z0-9_-]{11})$/.test(i),
    );
  check(
    ids(liked) &&
      ids(recent) &&
      recent.length <= 30 &&
      Array.isArray(lists) &&
      lists.length <= 40 &&
      lists.every(
        (l) =>
          l &&
          typeof l.name === "string" &&
          l.name.trim() &&
          l.name.length <= 50 &&
          ids(l.ids),
      ),
    "Library limit reached or invalid data.",
  );
  const result = await users.updateOne(session(q), {
    $set: {
      library: {
        liked,
        recent,
        lists: lists.map(({ name, ids }) => ({ name, ids })),
      },
    },
  });
  check(result.matchedCount, "Session expired. Sign in again.", 401);
  r.json({});
});
app.post("/api/logout", async (q, r) => {
  await users.updateOne(session(q), { $unset: { session: 1, expires: 1 } });
  r.clearCookie("sid").json({});
});
app.use(
  "/api",
  rateLimit({
    windowMs: 900000,
    limit: 25,
    handler: (q, r) =>
      r
        .status(429)
        .json({ error: "Too many attempts. Try again in 15 minutes." }),
  }),
);
async function login(r, u) {
  const sid = token(),
    maxAge = 7 * 86400000;
  await users.updateOne(
    { _id: u._id },
    { $set: { session: hash(sid), expires: new Date(Date.now() + maxAge) } },
  );
  r.cookie("sid", sid, {
    httpOnly: true,
    sameSite: "lax",
    secure: prod || origin.startsWith("https:"),
    maxAge,
  }).json(profile(u));
}
app.post("/api/google", async (q, r) => {
  check(env.GOOGLE_CLIENT_ID, "Google sign-in is disabled.");
  const ticket = await google
    .verifyIdToken({
      idToken: q.body.credential,
      audience: env.GOOGLE_CLIENT_ID,
    })
    .catch(() => null);
  const p = ticket?.getPayload();
  check(p?.email_verified, "Google verification failed.", 401);
  const u = await users.findOneAndUpdate(
    { identity: "google:" + p.sub },
    { $setOnInsert: { name: p.name || p.email, library: empty() } },
    { upsert: true, returnDocument: "after" },
  );
  await login(r, u);
});
app.post("/api/:action", async (q, r) => {
  const { action } = q.params,
    { name, password, code } = q.body,
    email = String(q.body.email || "")
      .trim()
      .toLowerCase();
  if (action !== "forgot")
    check(
      typeof password === "string" &&
        password.length >= 8 &&
        password.length <= 128,
      "Use 8–128 characters.",
    );
  if (action === "reset") {
    check(typeof code === "string" && code.length === 64, "Invalid link.");
    const result = await users.updateOne(
      { reset: hash(code), until: { $gt: new Date() } },
      {
        $set: { key: await passwordKey(password) },
        $unset: { session: 1, expires: 1, reset: 1, until: 1 },
      },
    );
    check(result.matchedCount, "Link expired or already used.");
    return r.clearCookie("sid").json({});
  }
  check(
    email.length <= 254 && /^[^\s@,<>;]+@[^\s@,<>;]+\.[^\s@,<>;]+$/.test(email),
    "Enter a valid email.",
  );
  const identity = "local:" + email;
  if (action === "register") {
    check(
      typeof name === "string" && name.trim() && name.length <= 50,
      "Enter your name.",
    );
    const u = {
      identity,
      key: await passwordKey(password),
      name: name.trim(),
      library: empty(),
    };
    await users.insertOne(u);
    return login(r, u);
  }
  const u = await users.findOne({ identity });
  if (action === "forgot") {
    check(smtp || !prod, "Email delivery has not been configured.", 503);
    if (u) {
      const reset = token(),
        url = origin + "/#reset=" + reset;
      await users.updateOne(
        { _id: u._id },
        { $set: { reset: hash(reset), until: new Date(Date.now() + 900000) } },
      );
      if (smtp)
        smtp
          .sendMail({
            from: env.SMTP_FROM || env.SMTP_USER,
            to: { address: email },
            subject: "Reset your Static password",
            text:
              "Open this link within 15 minutes to reset your password. If you did not request it, ignore this email.\n" +
              url,
          })
          .catch((e) => console.error("SMTP failure", e.code));
      else console.log("Development reset:", url);
    }
    return r.json({});
  }
  check(action === "login");
  const value = await passwordKey(password, u?.key.split(":")[0]);
  check(
    u && crypto.timingSafeEqual(Buffer.from(u.key), Buffer.from(value)),
    "Incorrect email or password.",
    401,
  );
  await login(r, u);
});
app.use((e, q, r, next) => {
  if (e.code === 11000)
    return r.status(409).json({ error: "Email already registered." });
  r.status(e.status || 500).json({
    error:
      e.status && !e.type ? e.message : "Request failed. Please try again.",
  });
});
async function start() {
  if (prod)
    check(
      env.APP_URL && origin.startsWith("https://") && env.MONGODB_URI,
      "Production requires HTTPS APP_URL and MONGODB_URI",
    );
  if (env.MONGODB_URI) {
    client = await MongoClient.connect(env.MONGODB_URI, {
      serverSelectionTimeoutMS: 8000,
    });
    users = client.db().collection("users");
    await users.createIndex({ identity: 1 }, { unique: true });
    await users.createIndex({ session: 1 }, { sparse: true });
  }
  return app.listen(port, () =>
    console.log("Static", origin, users ? "Connected" : "Guest mode"),
  );
}
if (require.main === module)
  start().catch((e) => {
    console.error("Startup failed", e.name, "Check MongoDB and APP_URL.");
    process.exit(1);
  });
module.exports = { start, close: () => client?.close() };