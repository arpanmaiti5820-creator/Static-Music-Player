const test = require("node:test"),
  assert = require("node:assert/strict");
const { MongoClient } = require("mongodb");
const db = "static_test_" + Date.now();
const port = Number(process.env.TEST_PORT || 3419);
const root = "http://localhost:" + port;
const mongo = process.env.TEST_MONGO || "mongodb://127.0.0.1:27017";
Object.assign(process.env, {
  MONGODB_URI: mongo + "/" + db,
  PORT: String(port),
  APP_URL: root,
  SMTP_HOST: "",
  NODE_ENV: "test",
  JAMENDO_CLIENT_ID: "test",
});
const { start, close } = require("./server");
test("Registration, user isolation, streaming metadata, password recovery and sessions", async (t) => {
  const connection = await MongoClient.connect(mongo, {
    serverSelectionTimeoutMS: 4000,
  });
  const server = await start();
  const log = console.log,
    realFetch = global.fetch;
  t.after(async () => {
    console.log = log;
    global.fetch = realFetch;
    server.close();
    await close();
    await connection.db(db).dropDatabase();
    await connection.close();
  });
  let cookie = "",
    code;
  console.log = (msg, url) => {
    if (msg === "Development reset:") code = url.split("=")[1];
  };
  async function call(
    route,
    data,
    status = 200,
    method = data ? "POST" : "GET",
  ) {
    const r = await realFetch(root + "/api/" + route, {
      method,
      headers: { cookie, origin: root, "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const result = await r.json();
    assert.equal(r.status, status, JSON.stringify(result));
    if (r.headers.has("set-cookie"))
      cookie = r.headers.get("set-cookie").split(";")[0];
    return result;
  }
  const a = { name: "Arpan", email: "a@example.org", password: "testing123" };
  const lib = {
    liked: ["0"],
    recent: ["1"],
    lists: [{ name: "Study", ids: ["2", "3"] }],
  };
  await call("library", lib, 401, "PUT");
  await call("register", a);
  await call("register", a, 409);
  await call("library", lib, 200, "PUT");
  await call("library", { ...lib, liked: ["invalid"] }, 400, "PUT");
  await call("logout", {});
  await call("register", { ...a, email: "b@example.org" });
  assert.deepEqual((await call("me")).user.library.liked, []);
  await call("login", a);
  assert.deepEqual((await call("me")).user.library, lib);
  const old = cookie;
  await call("forgot", { email: a.email });
  assert.equal(code.length, 64);
  const password = "new-password";
  await call("reset", { code, password });
  cookie = old;
  assert.equal((await call("me")).user, null);
  await call("reset", { code, password }, 400);
  await call("login", a, 401);
  await call("login", { ...a, password });
  global.fetch = async (url) => ({
    json: async () => ({
      headers: { status: "success" },
      results: [
        {
          id: "42",
          audio: "https://example.org/music.mp3",
          name: "Sample",
          artist_name: "Artist",
        },
      ],
    }),
  });
  assert.equal((await call("tracks?ids=42"))[0].id, "j42");
});
