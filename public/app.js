const $ = (s) => document.querySelector(s),
  audio = $("audio"),
  dialog = $("dialog"),
  input = $("#search input");
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const icon = (id, fill = false) =>
  '<svg aria-hidden="true" class="' +
  id +
  (fill ? " fill" : "") +
  '"><use href="/icons.svg#' +
  id +
  '"/></svg>';
const btn = (a, i, label, on = false) =>
  '<button data-a="' +
  a +
  '" title="' +
  esc(label) +
  '" aria-label="' +
  esc(label) +
  '" class="' +
  (on ? "on" : "") +
  '">' +
  icon(i, on && i === "heart") +
  "</button>";
const time = (n) =>
  Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
const tracks = Object.create(null);
let config = {},
  lib,
  view = "home",
  current = null,
  queue = [],
  visible = [],
  shuffle = false,
  repeat = 0,
  audioOnly = false,
  showAllAudio = false,
  messageTimer,
  request = 0,
  writes = Promise.resolve();
async function api(route, data, method = data ? "POST" : "GET") {
  const r = await fetch("/api/" + route, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error);
  return result;
}
function toast(msg) {
  clearTimeout(messageTimer);
  $("output").textContent = msg;
  messageTimer = setTimeout(() => ($("output").textContent = ""), 3500);
}
function save() {
  const copy = structuredClone(lib);
  if (config.user)
    writes = writes
      .then(() => api("library", copy, "PUT"))
      .catch((e) => toast("Not synced. " + e.message));
  else localStorage.setItem("static-guest", JSON.stringify(copy));
}
const list = () => lib.lists[Number(view.slice(5))];
const names = {
  home: "Discover",
  browse: "Browse",
  online: "Jamendo",
  files: "My files",

  liked: "Liked songs",
  recent: "Recently played",
  queue: "Play queue",
  search: "Search results",
};
function sidebar() {
  const nav = (id, i, title = names[id]) =>
    '<button data-a="nav:' +
    id +
    '" class="' +
    (id === view ? "active" : "") +
    '">' +
    icon(i) +
    '<span class="clip">' +
    esc(title) +
    "</span></button>";
  $("aside").innerHTML =
    '<div class="logo">' +
    icon("audio-lines") +
    'Static</div><div class="label">Menu</div>' +
    nav("home", "compass") +
    nav("browse", "layout-grid") +
    nav("files", "folder-open", "My files") +
    '<div class="label">Your library</div>' +
    nav("liked", "heart") +
    nav("recent", "history") +
    nav("queue", "list-music") +
    '<div class="label">Playlists</div><button class="new" data-a="new">' +
    icon("plus") +
    "New playlist</button>" +
    lib.lists.map((l, i) => nav("list-" + i, "list-music", l.name)).join("");
}
const picture = (t) => '<img src="' + esc(t.cover) + '" alt="">';
const title = (t) =>
  '<div class="clip"><b>' +
  esc(t.title) +
  "</b><small>" +
  esc(t.artist) +
  "</small></div>";
const like = (id) =>
  tracks[id]?.device
    ? ""
    : btn(
        "like:" + id,
        "heart",
        lib.liked.includes(id) ? "Unlike" : "Like",
        lib.liked.includes(id),
      );
function row(id, i) {
  const t = tracks[id];
  if (!t)
    return (
      '<div class="row">Unavailable online track ' +
      esc(id) +
      (view === "liked"
        ? like(id)
        : view.startsWith("list-")
          ? btn("remove:" + id, "x", "Remove")
          : "") +
      "</div>"
    );
  return (
    '<div class="row ' +
    (t.video ? "ytRow " : "") +
    (id === current ? "selected" : "") +
    '"><span class="num">' +
    String(i + 1).padStart(2, "0") +
    '</span><button class="track" data-a="play:' +
    id +
    '">' +
    picture(t) +
    title(t) +
    '</button><span class="genre">' +
    esc(t.genre) +
    "</span>" +
    (t.video
      ? '<span class="ytLabel">YouTube</span>'
      : t.link
        ? '<span class="jamLabel">Jamendo</span>'
        : "") +
    downloadLink(t) +
    like(id) +
    "<span>" +
    (t.duration ? time(t.duration) : "") +
    "</span>" +
    btn("more:" + id, "ellipsis", "Track options") +
    "</div>"
  );
}
const hero = document.createElement("div");
hero.className = "hero discover";
hero.innerHTML = "<h1>Discover music</h1>";
$("header").after(hero);
const form = $("#search");
form.querySelector("kbd").remove();
form.insertAdjacentHTML(
  "beforeend",
  '<button type="submit" class="primary">Search</button>',
);
let fileQuery = "",
  results = [],
  nextPage = "",
  submitted = "",
  notice = "",
  loading = false,
  downloads = false;
function downloadLink(t, full = false) {
  if (!t.download) return "";
  return (
    '<a class="download ' +
    (full ? "full" : "") +
    '" href="' +
    esc(t.download) +
    '" download target="_blank" rel="noopener noreferrer" title="Download from Jamendo" aria-label="Download ' +
    esc(t.title) +
    '">' +
    icon("download") +
    (full ? "Download MP3" : "") +
    "</a>"
  );
}
function displaySearch() {
  const home = view === "home";
  hero.hidden = !home;
  $("header").classList.toggle("atHome", home);
  if (home && form.parentElement !== hero) hero.append(form);
  if (!home && form.parentElement !== $("header")) $("#account").before(form);
  input.placeholder =
    view === "files" ? "Filter my files" : "Search songs or artists";
}
function catalog() {
  if (view === "files") {
    visible = deviceIds.filter((id) =>
      tracks[id].title.toLowerCase().includes(fileQuery.toLowerCase()),
    );
    return (
      '<div class="head"><h2>My files</h2><button class="outline" data-a="import">' +
      icon("plus") +
      'Open audio</button></div><p class="empty">Play music from this device. Files stay on your device and must be selected again after a reload.</p>' +
      (visible.length
        ? '<div id="rows">' + visible.map(row).join("") + "</div>"
        : deviceIds.length
          ? "<p>No matches in your files.</p>"
          : "")
    );
  }
  // Match files the listener has opened on this device, without uploading them.
  const normalizeTitle = (text) =>
    text
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[._-]+/g, " ")
      .trim();
  const words = normalizeTitle(submitted).split(/\s+/);
  const localMatches =
    submitted && !downloads
      ? deviceIds.filter((id) =>
          words.every((word) =>
            normalizeTitle(tracks[id].title).includes(word),
          ),
        )
      : [];
  const audioMatches = results.filter(
    (id) => !tracks[id].video && (!downloads || tracks[id].download),
  );
  const videos =
    audioOnly || downloads ? [] : results.filter((id) => tracks[id].video);
  const collapse =
    videos.length > 0 && !showAllAudio && audioMatches.length > 4;
  visible = [
    ...localMatches,
    ...(collapse ? audioMatches.slice(0, 4) : audioMatches),
    ...videos,
  ];
  const tags = [
    "Hindi songs",
    "Bengali songs",
    "Bollywood",
    "English songs",
    "Lo-fi",
    "Jazz",
  ];
  let html =
    '<div class="tags">' +
    tags
      .map(
        (g) =>
          '<button data-a="find:' +
          g +
          '" class="' +
          (submitted === g ? "active" : "") +
          '">' +
          g +
          "</button>",
      )
      .join("") +
    "</div>";
  const heading = submitted
    ? "Results for “" + esc(submitted) + "”"
    : "Discover tracks";
  html +=
    '<div class="head catalogHead"><h2>' +
    heading +
    "</h2>" +
    '<div class="filters">' +
    (config.youtube
      ? '<button data-a="audioOnly" aria-pressed="' +
        audioOnly +
        '">' +
        icon("headphones") +
        "Audio only</button>"
      : "") +
    (config.online
      ? '<button data-a="downloadable" aria-pressed="' +
        downloads +
        '">' +
        icon("download") +
        "Downloadable</button>"
      : "") +
    "</div></div>";
  if (notice) html += '<p class="empty" role="status">' + esc(notice) + "</p>";
  if (!visible.length && !loading) {
    if (downloads)
      html +=
        "<p>No downloads in these results. Clear the filter to see all tracks.</p>";
    else if (audioOnly)
      html +=
        '<p class="empty">No audio match. Open a copy you own or turn off Audio only to see YouTube results.</p><button class="outline" data-a="import">Open audio file</button>';
    else if (!notice)
      html +=
        '<p class="empty">' +
        (submitted
          ? "No results found. Try another song or artist."
          : "Search by song title or artist, or choose a suggestion above.") +
        "</p>";
  }
  if (!submitted && visible.length && !downloads) {
    html +=
      '<div class="grid">' +
      visible
        .slice(0, 4)
        .map(
          (id) =>
            '<button class="card" data-a="play:' +
            id +
            '"><div class="art">' +
            picture(tracks[id]) +
            "<span>" +
            icon(current === id && !paused() ? "pause" : "play", true) +
            "</span></div>" +
            title(tracks[id]) +
            "</button>",
        )
        .join("") +
      "</div>";
  }
  const groups = [
    visible.filter((id) => !tracks[id].video && !tracks[id].device),
    visible.filter((id) => tracks[id].video),
  ];
  html += '<div id="rows">';
  if (localMatches.length)
    html +=
      '<div class="provider">' +
      icon("folder-open") +
      "My files · Audio</div>" +
      localMatches.map(row).join("");
  if (videos.length && !audioMatches.length && !localMatches.length) {
    html +=
      '<p class="empty">Only YouTube videos matched. For background listening, open an audio file you own.</p><button class="outline" data-a="import">Open audio file</button>';
  }
  for (const [i, ids] of groups.entries()) {
    if (!ids.length) continue;
    html +=
      '<div class="provider">' +
      icon(i ? "video" : "headphones") +
      (i ? "YouTube" : "Jamendo · Audio") +
      "</div>" +
      ids.map(row).join("");
    if (!i && collapse)
      html += wide(
        "showAudio",
        "Show all " + audioMatches.length + " Jamendo tracks",
      );
  }
  return (
    html +
    "</div>" +
    (!downloads && !audioOnly && nextPage && !loading
      ? wide("moreVideos", "More YouTube results")
      : "")
  );
}
function render() {
  sidebar();
  displaySearch();
  if (["home", "files", "browse"].includes(view)) {
    $("section").innerHTML = catalog();
    return;
  }
  const pl = view.startsWith("list-");
  visible = pl ? list().ids : view === "queue" ? queue : lib[view];
  let html =
    '<div class="head"><h2>' +
    esc(pl ? list().name : names[view]) +
    "</h2>" +
    (pl
      ? "<div>" +
        btn("rename", "pencil", "Rename") +
        btn("delete", "trash-2", "Delete") +
        "</div>"
      : "") +
    "</div>";
  if (!visible.length)
    html +=
      '<p class="empty">' +
      (pl
        ? "Use the three dots beside a song to add it here."
        : "Find songs in Discover to get started.") +
      "</p>" +
      wide("nav:home", "Explore music");
  else if (visible.some(playable))
    html +=
      '<button data-a="all" class="primary">' +
      icon("play", true) +
      "Play all</button>";
  $("section").innerHTML =
    html + '<div id="rows">' + visible.map(row).join("") + "</div>";
}
// One submitted query, two independent providers. Preserve each provider's result order.
async function lookup(more = false) {
  if (more && (!nextPage || loading)) return;
  const n = ++request;
  if (!more) {
    showAllAudio = false;
    submitted = input.value.trim();
    results = [];
    nextPage = "";
    notice = "";
  }
  const jobs = [];
  if (!more && config.online)
    jobs.push([
      "Jamendo",
      api("tracks?" + new URLSearchParams({ search: submitted })),
    ]);
  if (config.youtube && submitted)
    jobs.push([
      "YouTube",
      api(
        "youtube?" +
          new URLSearchParams({
            search: submitted,
            ...(more ? { page: nextPage } : {}),
          }),
      ),
    ]);
  loading = !!jobs.length;
  notice = loading ? (more ? "Loading more…" : "Searching…") : "";
  const errors = [];
  if (!config.online && !more)
    errors.push("Jamendo audio needs JAMENDO_CLIENT_ID in .env.");
  if (!config.youtube && submitted)
    errors.push("YouTube needs YOUTUBE_API_KEY in .env.");
  if (!jobs.length) {
    notice = errors.join(" ");
    render();
    return;
  }
  render();
  const responses = await Promise.allSettled(jobs.map(([, call]) => call));
  if (n !== request) return;
  for (const [i, r] of responses.entries()) {
    const name = jobs[i][0];
    if (r.status === "rejected") {
      errors.push(name + " — " + r.reason.message);
      continue;
    }
    if (name === "YouTube") {
      results.push(...r.value.items.map(registerVideo));
      nextPage = r.value.next;
    } else
      for (const t of r.value) {
        tracks[t.id] = t;
        results.push(t.id);
      }
  }
  results = [...new Set(results)];
  notice = errors.join(" ");
  loading = false;
  render();
}
function go(id) {
  document.body.classList.remove("open");
  window.scrollTo(0, 0);
  view = id;
  input.value = id === "files" ? fileQuery : submitted;
  render();
}
function searchHere() {
  if (view === "files") {
    fileQuery = input.value.trim();
    render();
    return;
  }
  view = "home";
  downloads = false;
  window.scrollTo(0, 0);
  lookup();
}
let expanded = true;
function showCover(t) {
  dock.classList.toggle("listening", !paused());
  dock.classList.toggle("audioCover", expanded);
  dock.hidden = !expanded;
  dock.innerHTML = expanded
    ? '<div class="album">' +
      picture(t) +
      '</div><div class="details"><small>NOW PLAYING · ' +
      (t.device ? "MY FILES" : "JAMENDO") +
      "</small><h2>" +
      esc(t.title) +
      "</h2><p>" +
      esc(t.artist) +
      '</p><div class="coverActions">' +
      btn("prev", "skip-back", "Previous") +
      btn("toggle", paused() ? "play" : "pause", paused() ? "Play" : "Pause") +
      btn("next", "skip-forward", "Next") +
      like(t.id) +
      downloadLink(t) +
      "</div></div>" +
      btn("expand", "chevron-down", "Collapse artwork")
    : "";
}
function player() {
  const t = tracks[current];
  $("#now").innerHTML = t
    ? '<button class="nowTrack" data-a="expand" title="Show now playing">' +
      picture(t) +
      title(t) +
      "</button>" +
      like(current) +
      downloadLink(t)
    : icon("music") +
      '<div class="clip"><b>Nothing playing</b><small>Select a song</small></div>';
  if (t && !t.video) showCover(t);
  if (!t) progress(0, 0);
  else if (!t.video)
    $("#duration").textContent = t.duration ? time(t.duration) : "–:––";
  $("#buttons").innerHTML =
    btn("shuffle", "shuffle", "Shuffle", shuffle) +
    '<button data-a="prev" title="Previous">' +
    icon("skip-back", true) +
    '</button><button data-a="toggle" id="toggle" title="' +
    (paused() ? "Play" : "Pause") +
    '">' +
    icon(paused() ? "play" : "pause", true) +
    '</button><button data-a="next" title="Next">' +
    icon("skip-forward", true) +
    "</button>" +
    btn(
      "repeat",
      repeat === 2 ? "repeat-1" : "repeat",
      ["Repeat off", "Repeat queue", "Repeat one"][repeat],
      repeat > 0,
    );
  $("#mute").innerHTML = icon(
    audio.muted || !audio.volume ? "volume-x" : "volume-2",
  );
}
function registerVideo(t) {
  const decode = (s) =>
    s.replace(
      /&(?:amp|lt|gt|quot|apos|#39|#x27);/gi,
      (x) =>
        ({ "&amp;": "&", "&gt;": ">", "&lt;": "<", "&quot;": '"' })[
          x.toLowerCase()
        ] || "'",
    );
  t.title = decode(t.title);
  t.artist = decode(t.artist);
  tracks[t.id] = t;
  return t.id;
}
async function restoreVideos() {
  const ids = [
    ...new Set([
      ...lib.liked,
      ...lib.recent,
      ...lib.lists.flatMap((l) => l.ids),
    ]),
  ].filter((id) => /^y[\w-]{11}$/.test(id));
  while (config.youtube && ids.length) {
    const batch = ids.splice(0, 50).map((id) => id.slice(1));
    const data = await api("youtube?ids=" + batch.join(","));
    data.items.forEach(registerVideo);
    render();
  }
}

const dock = document.createElement("div");
dock.id = "videoDock";
dock.hidden = true;
$("header").after(dock);
let resumeVideoOnReturn = false;
let yt = null,
  ready = false,
  playing = false,
  ytLoader = null,
  version = 0;
const isVideo = () => !!tracks[current]?.video;
const paused = () => (isVideo() ? !playing : audio.paused);
function loadPlayer() {
  if (window.YT?.Player) return Promise.resolve();
  if (!ytLoader)
    ytLoader = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const timeout = setTimeout(
        () => reject(Error("Player timed out")),
        15000,
      );
      window.onYouTubeIframeAPIReady = () => {
        clearTimeout(timeout);
        resolve();
      };
      script.onerror = () => {
        clearTimeout(timeout);
        reject(Error("Player unavailable"));
      };
      script.src = "https://www.youtube.com/iframe_api";
      document.head.append(script);
    }).catch((e) => {
      ytLoader = null;
      throw e;
    });
  return ytLoader;
}
function clearVideo() {
  resumeVideoOnReturn = false;
  version++;
  playing = false;
  ready = false;
  if (yt) {
    yt.destroy();
    yt = null;
  }
  dock.hidden = true;
  dock.replaceChildren();
}
function ytMessage(text) {
  const status = $("#videoStatus");
  if (status) status.textContent = text;
}
async function openVideo(t) {
  clearVideo();
  dock.classList.remove("listening");
  dock.classList.remove("audioCover");
  const v = version;
  dock.hidden = false;
  dock.innerHTML =
    '<div class="screen"><div id="videoFrame"></div></div><div class="videoNote"><span class="ytLabel">YouTube</span><b>' +
    esc(t.title) +
    '</b><small id="videoStatus" role="status">Loading YouTube…</small></div>' +
    btn("stopVideo", "x", "Stop and close YouTube player");
  window.scrollTo(0, 0);
  try {
    await loadPlayer();
    if (v !== version) return;
    yt = new YT.Player("videoFrame", {
      width: "100%",
      height: "100%",
      videoId: t.video,
      playerVars: {
        playsinline: 1,
        origin: location.origin,
        controls: 1,
        autoplay: 0,
      },
      events: {
        onReady: (e) => {
          if (v !== version) return;
          ready = true;
          e.target.setVolume(Number(vol.value));
          if (audio.muted) e.target.mute();
          ytMessage("Press play in the video if needed.");
          if (!document.hidden) e.target.playVideo();
          else resumeVideoOnReturn = true;
        },
        onAutoplayBlocked: () => {
          if (v === version) ytMessage("Press play in the video to start.");
        },
        onStateChange: (e) => {
          if (v !== version) return;
          if (e.data === 1 && document.hidden) {
            resumeVideoOnReturn = true;
            e.target.pauseVideo();
            return;
          }
          playing = e.data === 1 || e.data === 3;
          if (e.data === 1) {
            resumeVideoOnReturn = false;
            ytMessage(t.artist + " · Pauses in other tabs");
            remember();
          } else if (e.data === 0 && !document.hidden) {
            playing = false;
            if (repeat === 2) {
              e.target.seekTo(0, true);
              e.target.playVideo();
            } else step(1, true);
          }
          player();
          render();
        },
        onError: (e) => {
          if (v !== version) return;
          playing = false;
          ready = false;
          ytMessage(
            "Playback unavailable (" + e.data + "). Choose another result.",
          );
          player();
        },
      },
    });
  } catch {
    if (v === version)
      ytMessage("YouTube could not load. Check your connection and try again.");
  }
}
const playable = (id) => !!(tracks[id]?.src || tracks[id]?.video);
const deviceIds = [];
const picker = document.createElement("input");
picker.type = "file";
picker.accept = "audio/*,.mp3,.m4a,.flac,.ogg,.wav,.aac";
picker.multiple = true;
picker.onchange = () => {
  const added = [];
  for (const file of picker.files) {
    if (
      !file.type.startsWith("audio/") &&
      !/\.(mp3|m4a|flac|ogg|wav|aac)$/i.test(file.name)
    )
      continue;
    const id = "d" + deviceIds.length;
    tracks[id] = {
      id,
      device: true,
      title: file.name.replace(/\.[^.]+$/, ""),
      artist: "On this device",
      genre: "Local",
      cover: "/hero.webp",
      src: URL.createObjectURL(file),
    };
    deviceIds.push(id);
    added.push(id);
  }
  picker.value = "";
  if (!added.length) return toast("Choose a supported audio file.");
  fileQuery = "";
  go("files");
  start(added[0], deviceIds);
};
audio.onloadedmetadata = () => {
  const t = tracks[current];
  if (!t || t.video || !Number.isFinite(audio.duration)) return;
  t.duration = audio.duration;
  player();
  render();
};
if ("mediaSession" in navigator) {
  for (const [action, handler] of Object.entries({
    play: () => (current ? start(current) : toggle()),
    pause: () => {
      resumeVideoOnReturn = false;
      if (!paused()) toggle();
    },
    nexttrack: () => step(1),
    previoustrack: () => step(-1),
  })) {
    try {
      navigator.mediaSession.setActionHandler(action, handler);
    } catch {}
  }
}
function progress(seconds, duration) {
  $("#elapsed").textContent = time(seconds || 0);
  $("#duration").textContent = duration ? time(duration) : "–:––";
  $("#seek").value = duration ? (1000 * seconds) / duration : 0;
  paint($("#seek"));
}
setInterval(() => {
  if (!ready || !yt) return;
  progress(yt.getCurrentTime(), yt.getDuration());
  const volume = yt.getVolume();
  if (Number.isFinite(volume) && volume >= 0 && volume <= 100) {
    vol.value = volume;
    paint(vol);
    audio.volume = volume / 100;
    audio.muted = yt.isMuted();
    $("#mute").innerHTML = icon(
      audio.muted || !audio.volume ? "volume-x" : "volume-2",
    );
  }
}, 500);
document.addEventListener("visibilitychange", () => {
  // Only pause the embedded YouTube player. The HTML audio element stays mounted.
  if (!isVideo() || !ready || !yt) return;
  if (document.hidden) {
    const state = yt.getPlayerState?.();
    if (state === 1 || state === 3 || (state == null && playing)) {
      resumeVideoOnReturn = true;
      yt.pauseVideo();
    }
  } else if (resumeVideoOnReturn) {
    resumeVideoOnReturn = false;
    ytMessage("Resuming… Press play if needed.");
    yt.playVideo();
  }
});
function start(id, ids) {
  if (!playable(id)) return toast("Choose an available track.");
  const t = tracks[id];
  // Keep audio listening sessions audio-only, even with mixed search results.
  if (ids)
    queue = ids.filter(
      (x) =>
        playable(x) &&
        (t.video || !["home", "browse"].includes(view) || !tracks[x].video),
    );
  if (t.video && document.hidden) return;
  if (t.video) {
    audio.pause();
    if (id === current && ready) {
      yt.playVideo();
      return;
    }
    if (navigator.mediaSession) navigator.mediaSession.metadata = null;
    current = id;
    progress(0, 0);
    openVideo(t);
    player();
    render();
    return;
  }
  if (isVideo()) clearVideo();

  if (current !== id || !audio.src || audio.error) {
    current = id;
    audio.src = t.src;
    progress(0, t.duration);
    if (ids && expanded) window.scrollTo({ top: 0, behavior: "smooth" });
    if (window.MediaMetadata && navigator.mediaSession) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: t.title,
          artist: t.artist,
          artwork: [{ src: new URL(t.cover, location.href).href }],
        });
      } catch {}
    }
  }
  audio.play().catch((e) => {
    if (e.name !== "AbortError")
      toast("This audio could not play. Try another track.");
  });
  player();
  render();
}
function step(dir, end = false) {
  if (!queue.length || !current) return toggle();
  let i = queue.indexOf(current) + dir;
  if (shuffle && queue.length > 1)
    i =
      (queue.indexOf(current) +
        1 +
        Math.floor(Math.random() * (queue.length - 1))) %
      queue.length;
  else if (end && repeat === 0 && i >= queue.length) return player();
  start(queue[(i + queue.length) % queue.length]);
}
audio.onended = () => {
  if (isVideo()) return;
  repeat === 2 ? start(current) : step(1, true);
};
audio.onplaying = () => {
  if (isVideo()) return;
  remember();
};
function remember() {
  if (current && !tracks[current]?.device && lib.recent[0] !== current) {
    lib.recent = [current, ...lib.recent.filter((x) => x !== current)].slice(
      0,
      30,
    );
    save();
  }
  player();
  render();
}
audio.onpause = () => {
  player();
  render();
};
function paint(el) {
  el.style.setProperty("--value", (el.value / el.max) * 100 + "%");
}
audio.ontimeupdate = () => {
  if (isVideo()) return;
  $("#elapsed").textContent = time(audio.currentTime);
  $("#seek").value = (1000 * audio.currentTime) / audio.duration || 0;
  paint($("#seek"));
};
$("#seek").oninput = (e) => {
  if (isVideo()) {
    if (ready) yt.seekTo((e.target.value * yt.getDuration()) / 1000, true);
    return;
  }
  if (audio.duration)
    audio.currentTime = (e.target.value * audio.duration) / 1000;
};
const vol = $("#volume");
vol.max = 100;
vol.oninput = () => {
  if (ready) {
    yt.unMute();
    yt.setVolume(Number(vol.value));
  }
  audio.muted = false;
  audio.volume = vol.value / 100;
  paint(vol);
  player();
};
function modal(heading, body) {
  dialog.innerHTML =
    '<div class="head"><h2>' +
    esc(heading) +
    "</h2>" +
    btn("close", "x", "Close") +
    "</div>" +
    body +
    '<p role="alert" id="error"></p>';
  if (!dialog.open) dialog.showModal();
}
function edit(id, rename = false) {
  modal(
    rename ? "Rename playlist" : "New playlist",
    '<form><input aria-label="Playlist name" maxlength="50" placeholder="Playlist name" required value="' +
      (rename ? esc(list().name) : "") +
      '"><button class="primary">Save</button></form>',
  );
  $("dialog form").onsubmit = (e) => {
    e.preventDefault();
    const name = $("dialog input").value.trim();
    if (!name || lib.lists.some((l) => l.name === name))
      return ($("#error").textContent = "Choose a unique name.");
    if (!rename && lib.lists.length >= 40)
      return ($("#error").textContent = "Maximum 40 playlists.");
    if (rename) list().name = name;
    else lib.lists.push({ name, ids: id ? [id] : [] });
    save();
    dialog.close();
    go(rename ? view : "list-" + (lib.lists.length - 1));
  };
}
const wide = (a, label) =>
  '<button class="wide" data-a="' + a + '">' + esc(label) + "</button>";
function options(id) {
  const t = tracks[id];
  if (t.device) return modal(t.title, wide("enqueue:" + id, "Add to queue"));
  modal(
    t.title,
    "<p>" +
      esc(t.artist) +
      " · " +
      esc(t.genre) +
      "</p>" +
      (t.license
        ? '<a target="_blank" rel="noopener" href="' +
          esc(t.license) +
          '">Track license</a>'
        : "") +
      downloadLink(t, true) +
      wide("enqueue:" + id, "Add to queue") +
      (view.startsWith("list-")
        ? wide("remove:" + id, "Remove from playlist")
        : "") +
      "<p>Add to playlist</p>" +
      lib.lists.map((l, i) => wide("add:" + id + ":" + i, l.name)).join("") +
      wide("new:" + id, "+ New playlist"),
  );
}
let reset = location.hash.match(/^#reset=([a-f0-9]{64})$/)?.[1];
async function authorize(action, data) {
  try {
    await writes;
    await api(action, data);
    dialog.close();
    if (action === "forgot")
      return modal(
        "Check your email",
        "<p>If a password account exists, a reset link will be sent. It expires in 15 minutes.</p>",
      );
    if (action === "reset") {
      reset = null;
      history.replaceState(null, "", "/");
      location.reload();
      return;
    }
    location.reload();
  } catch (e) {
    if ($("#error")) $("#error").textContent = e.message;
  }
}
// Share one Google Identity Services client across both account forms.
let googleLoader,
  googleInitialized = false;
function getGoogleClient() {
  if (window.google?.accounts?.id)
    return Promise.resolve(window.google.accounts.id);
  if (!googleLoader)
    googleLoader = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const fail = () => {
        clearTimeout(timer);
        script.remove();
        reject(new Error("Google sign-in could not load."));
      };
      const timer = setTimeout(fail, 12000);
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onerror = fail;
      script.onload = () => {
        clearTimeout(timer);
        const client = window.google?.accounts?.id;
        if (client) resolve(client);
        else fail();
      };
      document.head.appendChild(script);
    }).catch((err) => {
      googleLoader = null;
      throw err;
    });
  return googleLoader;
}
async function showGoogleButton() {
  const slot = $("#googleSignIn");
  if (!slot) return;
  const id = String(config.google || "").trim();
  const fallback = (message, retry = false) => {
    slot.innerHTML =
      '<button type="button" class="outline wide" disabled style="opacity:.72">Continue with Google</button><small role="status" style="white-space:normal;text-align:center;line-height:1.5">' +
      esc(message) +
      "</small>";
    if (retry) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "wide";
      button.textContent = "Try again";
      button.onclick = showGoogleButton;
      slot.appendChild(button);
    }
  };
  if (!id.endsWith(".apps.googleusercontent.com")) {
    fallback("Google sign-in is not configured on this server.");
    return;
  }
  slot.innerHTML =
    '<button class="outline wide" type="button" disabled aria-busy="true">Continue with Google</button>';
  try {
    const client = await getGoogleClient();
    if (!slot.isConnected || !dialog.open) return;
    if (!googleInitialized) {
      client.initialize({
        client_id: id,
        ux_mode: "popup",
        auto_select: false,
        callback: ({ credential }) => {
          if (!dialog.open || !$("#googleSignIn")) return;
          if (!credential) {
            $("#error").textContent = "Google sign-in was not completed.";
            return;
          }
          authorize("google", { credential });
        },
      });
      googleInitialized = true;
    }
    const mount = document.createElement("div");
    mount.style.cssText = "min-height:40px;display:flex;justify-content:center";
    slot.replaceChildren(mount);
    client.renderButton(mount, {
      type: "standard",
      text: "continue_with",
      shape: "pill",
      theme: "outline",
      size: "large",
      locale: "en",
      width: Math.min(400, Math.floor(slot.clientWidth)),
    });
    setTimeout(() => {
      if (
        mount.isConnected &&
        !mount.querySelector('iframe,button,[role="button"]')
      )
        fallback(
          "Google sign-in is unavailable. Check your connection or browser settings.",
          true,
        );
    }, 8000);
  } catch {
    if (slot.isConnected)
      fallback(
        "Google sign-in could not load. Check your connection or browser settings.",
        true,
      );
  }
}
const googleSection =
  '<div id="googleSignIn" style="min-height:40px;margin:4px 0 16px"></div><div style="display:flex;align-items:center;gap:12px;color:#bdbdc5;font-size:12px;margin:0 0 16px"><span style="flex:1;border-top:1px solid #424247"></span>or use email<span style="flex:1;border-top:1px solid #424247"></span></div>';
function auth(mode) {
  if (config.user && mode !== "reset")
    return modal(
      config.user.name,
      "<p>Your library is synced to this account.</p>" +
        wide("logout", "Sign out"),
    );
  if (!config.accounts)
    return modal(
      "Guest mode",
      "<p>Your library is saved in this browser. Set MONGODB_URI in .env and restart to enable accounts.</p>",
    );
  const login = mode === "login",
    register = mode === "register";
  const label = {
    login: "Sign in",
    register: "Create account",
    forgot: "Send reset link",
    reset: "Set new password",
  }[mode];
  modal(
    label,
    (login || register ? googleSection : "") +
      "<form>" +
      (register
        ? '<input required name="name" maxlength="50" placeholder="Name">'
        : "") +
      (mode !== "reset"
        ? '<input type="email" name="email" placeholder="Email" required>'
        : "") +
      (mode !== "forgot"
        ? '<input type="password" required name="password" minlength="8" maxlength="128" autocomplete="' +
          (login ? "current" : "new") +
          '-password" placeholder="Password (8+ characters)">'
        : "") +
      '<button class="primary">' +
      label +
      "</button></form>" +
      (login ? wide("auth:forgot", "Forgot password?") : "") +
      wide(
        login ? "auth:register" : "auth:login",
        login ? "Create account" : "Back to sign in",
      ),
  );
  $("dialog form").onsubmit = (e) => {
    e.preventDefault();
    authorize(mode, {
      ...Object.fromEntries(new FormData(e.target)),
      code: reset,
    });
  };
  if (login || register) showGoogleButton();
}
function toggle() {
  if (!current) {
    const first = queue[0] || visible.find(playable);
    if (first) return start(first, queue.length ? queue : visible);
    return toast("Choose a song in Discover.");
  }
  if (paused()) start(current);
  else if (isVideo()) {
    if (ready) yt.pauseVideo();
  } else audio.pause();
}
document.addEventListener("click", (e) => {
  const action = e.target.closest("[data-a]")?.dataset.a;
  if (!action) return;
  const [a, id, index] = action.split(":");
  switch (a) {
    case "stopVideo":
      clearVideo();
      current = null;
      progress(0, 0);
      player();
      render();
      return;
    case "expand":
      if (!isVideo()) {
        expanded = !expanded;
        player();
      }
      if (!dock.hidden)
        dock.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    case "nav":
      return go(id);
    case "import":
      return picker.click();
    case "find":
      input.value = id;
      return searchHere();
    case "showAudio":
      showAllAudio = true;
      return render();
    case "audioOnly":
      audioOnly = !audioOnly;
      if (audioOnly) {
        if (isVideo()) {
          clearVideo();
          current = null;
          progress(0, 0);
          player();
        }
        queue = queue.filter((id) => !tracks[id]?.video);
      }
      return render();
    case "downloadable":
      downloads = !downloads;
      return render();
    case "moreVideos":
      return lookup(true);
    case "play":
      return current === id && !paused() ? toggle() : start(id, visible);
    case "all":
      return start(visible.find(playable), visible);
    case "toggle":
      return toggle();
    case "prev":
      return step(-1);
    case "next":
      return step(1);
    case "shuffle":
      shuffle = !shuffle;
      return player();
    case "repeat":
      repeat = (repeat + 1) % 3;
      return player();
    case "close":
      return dialog.close();
    case "auth":
      return auth(id);
    case "logout":
      return authorize("logout", {});
    case "more":
      return options(id);
    case "new":
      return edit(id);
    case "rename":
      return edit(null, true);
    case "delete":
      return modal("Delete this playlist?", wide("confirm", "Delete playlist"));
    case "confirm":
      lib.lists.splice(Number(view.slice(5)), 1);
      dialog.close();
      save();
      return go("home");
    case "like":
      if (lib.liked.includes(id)) lib.liked = lib.liked.filter((x) => x !== id);
      else if (lib.liked.length < 300) lib.liked.unshift(id);
      else return toast("Maximum 300 likes.");
      break;
    case "enqueue":
      dialog.close();
      if (!queue.includes(id)) {
        queue.push(id);
        toast("Added to queue");
      } else toast("Already in queue");
      return render();
    case "add": {
      const l = lib.lists[index];
      if (l.ids.includes(id) || l.ids.length >= 300)
        return ($("#error").textContent =
          "Track already added or playlist full.");
      l.ids.push(id);
      toast("Added to " + l.name);
      break;
    }
    case "remove":
      list().ids = list().ids.filter((x) => x !== id);
      break;
  }
  dialog.close();
  save();
  render();
  player();
});
$("#search").insertAdjacentHTML("afterbegin", icon("search"));
$("#menu").innerHTML = icon("menu");
$("#menu").onclick = () => document.body.classList.add("open");
$("#shade").onclick = () => document.body.classList.remove("open");
$("#queue").innerHTML = icon("list-music");
$("#queue").onclick = () => go("queue");
$("#mute").onclick = () => {
  audio.muted = !audio.muted;
  if (ready) audio.muted ? yt.mute() : yt.unMute();

  player();
};
$("#account").onclick = () => auth("login");
form.onsubmit = (e) => {
  e.preventDefault();
  searchHere();
};
input.onsearch = () => {
  if (!input.value && submitted) searchHere();
};
document.onkeydown = (e) => {
  if (dialog.open || e.target.matches("input,button")) return;
  if (e.key === " " || e.key === "/") {
    e.preventDefault();
    e.key === " " ? toggle() : input.focus();
  }
};
async function init() {
  config = await api("me");
  lib = config.user?.library ||
    JSON.parse(localStorage.getItem("static-guest") || "null") || {
      liked: [],
      lists: [],
      recent: [],
    };
  $("#account").innerHTML =
    icon("circle-user-round") +
    '<span class="clip">' +
    esc(config.user?.name || "Sign in") +
    "</span>";

  const keep = (id) => !["0", "1", "2", "3"].includes(id);
  lib.liked = lib.liked.filter(keep);
  lib.recent = lib.recent.filter(keep);
  for (const l of lib.lists) l.ids = l.ids.filter(keep);
  vol.oninput();
  view = "home";
  lookup();
  if (reset) auth("reset");
  restoreVideos().catch((e) => toast(e.message));
  if (config.online) {
    const ids = [
      ...new Set([
        ...lib.liked,
        ...lib.recent,
        ...lib.lists.flatMap((l) => l.ids),
      ]),
    ].filter((x) => x.startsWith("j"));
    while (ids.length) {
      const batch = ids.splice(0, 30).map((x) => x.slice(1));
      for (const t of await api("tracks?ids=" + batch.join(",")))
        tracks[t.id] = t;
      render();
    }
  }
}
init().catch((e) => toast(e.message));