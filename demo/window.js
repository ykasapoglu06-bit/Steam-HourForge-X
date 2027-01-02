const $ = (id) => document.getElementById(id);
const shell = $("shell"),
  frame = document.querySelector("iframe"),
  stage = $("stage");
const params = new URLSearchParams(location.search);
const en = params.get("lang") === "en";
if (params.has("embed")) {
  document.querySelector("footer a").hidden = true;
  document.body.classList.add("embedded");
}
if (en) {
  document.documentElement.lang = "en";
  document.querySelector("a").href = "../en/";
  ["Minimize", "Maximize", "Close"].forEach(
    (label, i) =>
      (document.querySelectorAll("header button")[i].ariaLabel = label),
  );
}
const hint = en ? "Demo · Sample data only" : $("info").textContent;
$("info").textContent = hint;
let mini = false,
  max = false,
  size = "M",
  glass = false,
  timer;
function layout() {
  let [w, h] = mini
    ? { S: [338, 440], M: [400, 520], L: [490, 630] }[size]
    : [1280, 820];
  const sw = stage.clientWidth,
    sh = stage.clientHeight;
  if (max) {
    w = sw;
    h = sh - 32;
  }
  shell.style.width = w + "px";
  shell.style.height = h + 32 + "px";
  shell.style.opacity = glass && mini ? 0.86 : 1;
  shell.style.setProperty(
    "--s",
    max ? 1 : Math.min(1, (sw - 24) / w, (sh - 28) / (h + 32)),
  );
  $("max").textContent = max ? "\ue923" : "\ue922";
  shell.classList.toggle("flat", max);
}
function minimize() {
  shell.hidden = true;
  $("restore").hidden = false;
  $("restore").focus();
}
$("restore").onclick = () => {
  shell.hidden = false;
  $("restore").hidden = true;
  layout();
};
$("min").onclick = minimize;
$("close").onclick = minimize;
$("max").onclick = () => {
  max = !max;
  layout();
};
document.querySelector("header").ondblclick = (e) => {
  if (!e.target.closest("button")) $("max").click();
};
stage.onpointermove = (e) => {
  if (e.target !== stage || max) return;
  shell.style.setProperty(
    "--x",
    5 - (10 * e.clientY) / stage.clientHeight + "deg",
  );
  shell.style.setProperty(
    "--y",
    (10 * e.clientX) / stage.clientWidth - 5 + "deg",
  );
};
function float(t) {
  if (!shell.hidden && !max && !shell.matches(":hover,:focus-within"))
    shell.style.setProperty("--lift", Math.sin(t / 1700) * 5 + "px");
  requestAnimationFrame(float);
}
if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
  requestAnimationFrame(float);
addEventListener("message", (e) => {
  if (
    e.origin !== location.origin ||
    e.source !== frame.contentWindow ||
    typeof e.data !== "string"
  )
    return;
  const msg = e.data;
  if (["mini", "full"].includes(msg)) {
    mini = msg === "mini";
    max = false;
  } else if (/^widget:[SML]$/.test(msg)) size = msg.at(-1);
  else if (msg.startsWith("glass:")) glass = msg === "glass:on";
  else if (msg.startsWith("status:"))
    $("title").textContent =
      "[" + msg.slice(7) + "]  Steam HourForge X  •  Desktop Edition";
  else if (msg.startsWith("notice:")) {
    $("info").textContent = msg.slice(7);
    clearTimeout(timer);
    timer = setTimeout(() => ($("info").textContent = hint), 3500);
  } else return;
  layout();
});
addEventListener("resize", layout);
layout();
frame.src = "./ui/?lang=" + (en ? "en" : "tr") + "&v=2";
