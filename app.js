const nav = document.querySelector("#lesson-nav");
const article = document.querySelector("#lesson-article");
const toc = document.querySelector("#toc");
const search = document.querySelector("#search");
const sidebar = document.querySelector("#sidebar");
const menuToggle = document.querySelector("#menu-toggle");
const scrim = document.querySelector("#mobile-scrim");
const crumb = document.querySelector("#crumb-current");
let lessons = [];
let currentId = "00";

const protectedPatterns = [
  /\b(mkfs(?:\.\w+)?|wipefs|sgdisk|fdisk|gdisk|parted|partprobe)\b/i,
  /\bmdadm\b.*--(?:create|zero|stop|remove|fail|grow)/is,
  /\bdd\b(?=.*\bof=\/dev\/)/is,
  /\/dev\/(?:sda|loop\d+|nvme\d+n\d+|vd[a-z]|VERIFIER_DISQUE)(?:[_\d]+)?/i,
  /\bvirsh\s+(?:destroy|undefine|start|shutdown|reboot|reset|attach|detach|edit|autostart|snapshot-create)\b/i,
  /\bxe\s+(?:sr-create|vm-install|vm-start|vm-shutdown|vm-destroy|vm-uninstall|vif-create|vbd-create|vbd-destroy)\b/i,
  /\blxc-(?:create|start|stop|destroy|snapshot)\b/i,
  /\blxc\s+(?:delete|stop|launch|init|storage\s+(?:create|delete)|network\s+(?:create|delete|attach))\b/i,
  /\b(?:snap\s+install|http\.server.*--bind 0\.0\.0\.0)\b/i,
  /\b(?:iptables|nft)\b/i,
  /\bufw\s+(?:allow|delete|reset)\b/i,
  /curl\b[\s\S]*\|\s*(?:sh|bash)/i,
  /\b(?:apt|apt-get)\s+(?:install|remove|purge|upgrade|full-upgrade)\b/i,
  /\bsystemctl\s+(?:start|stop|restart|enable|disable|mask|unmask)\b/i,
  /\b(?:passwd|chpasswd|useradd|usermod|groupadd)\b/i,
  /\b(?:mount|umount)\b/i,
  /\b(?:rm\s+-rf|exportfs\s+-ra)\b/i,
  /\bK3S_TOKEN\b/i,
  /node-token/i,
  /(?:>>|tee\s+-a|tee\s+|sed\s+-i\b)[^\n]*\/etc\/(?:fstab|exports|ssh)(?:\/|\b)/i,
  /\bchmod\s+0?777\b/i,
  /lxc\.apparmor\.profile\s*=\s*unconfined/i,
  /lxc\.cgroup\.devices\.allow\s*=\s*a/i,
];

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

function inlineMarkdown(value) {
  let html = escapeHtml(value);
  html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
  html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label, url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`);
  return html;
}

function slugify(text) {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

function tableCells(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(cell => cell.trim());
}

function renderMarkdown(markdown) {
  const lines = markdown.replace(/\r/g, "").split("\n");
  const html = [];
  const headings = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (/^\s*```/.test(line)) {
      const language = line.trim().slice(3).trim() || "text";
      const block = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) block.push(lines[i++]);
      if (i < lines.length) i++;
      const indent = line.length - line.trimStart().length;
      const code = block.map(row => row.startsWith(" ".repeat(indent)) ? row.slice(indent) : row).join("\n");
      const protectedBlock = protectedPatterns.some(pattern => pattern.test(code));
      const action = protectedBlock
        ? '<button class="blocked-copy" type="button" disabled aria-label="Copie désactivée pour ce bloc" title="Commande à examiner avant exécution">À vérifier</button>'
        : '<button class="copy-button" type="button" data-copy aria-label="Copier la commande">Copier</button>';
      html.push(`<div class="code-block"><div class="code-toolbar"><span class="code-lang">${escapeHtml(language)}</span>${action}</div><pre class="code-content"><code>${escapeHtml(code)}</code></pre>${protectedBlock ? '<p class="code-risk-note">Bloc protégé : il peut modifier des disques, des services, le réseau ou contenir un secret. Vérifiez-le manuellement dans un environnement isolé avant toute utilisation.</p>' : ""}</div>`);
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const title = heading[2].replace(/\s+#+\s*$/, "");
      const baseId = slugify(title) || "section";
      const id = headings.some(h => h.id === baseId) ? baseId + "-" + headings.length : baseId;
      headings.push({ level, title, id });
      html.push(`<h${level} id="${id}" class="subsection">${inlineMarkdown(title)}</h${level}>`);
      i++; continue;
    }
    if (/^\s*(---+|\*\s*\*\s*\*|___+)\s*$/.test(line)) { html.push("<hr>"); i++; continue; }
    if (line.includes("|") && i + 1 < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1])) {
      const heads = tableCells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) { rows.push(tableCells(lines[i++])); }
      html.push(`<div class="table-wrap"><table><thead><tr>${heads.map(cell => `<th>${inlineMarkdown(cell)}</th>`).join("")}</tr></thead><tbody>${rows.map(row => `<tr>${heads.map((_h, idx) => `<td>${inlineMarkdown(row[idx] || "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    if (/^\s*>/.test(line)) {
      const quote = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/, ""));
      html.push(`<blockquote><p>${inlineMarkdown(quote.join(" "))}</p></blockquote>`);
      continue;
    }
    const list = line.match(/^\s*([-*]|\d+\.)\s+(.+)$/);
    if (list) {
      const ordered = /^\d/.test(list[1]);
      const tag = ordered ? "ol" : "ul";
      const rows = [];
      while (i < lines.length) {
        const match = lines[i].match(/^\s*([-*]|\d+\.)\s+(.+)$/);
        if (!match || (ordered !== /^\d/.test(match[1]))) break;
        rows.push(`<li>${inlineMarkdown(match[2])}</li>`);
        i++;
      }
      html.push(`<${tag}>${rows.join("")}</${tag}>`);
      continue;
    }
    const paragraph = [line.trim()];
    i++;
    while (i < lines.length && lines[i].trim() && !/^\s*```/.test(lines[i]) && !/^(#{1,6})\s/.test(lines[i]) && !/^\s*>/.test(lines[i]) && !/^\s*([-*]|\d+\.)\s+/.test(lines[i])) paragraph.push(lines[i++].trim());
    html.push(`<p>${inlineMarkdown(paragraph.join(" "))}</p>`);
  }
  return { html: html.join("\n"), headings };
}

function renderNav(filter = "") {
  const needle = filter.trim().toLocaleLowerCase("fr");
  const shown = lessons.filter(lesson => !needle || `${lesson.id} ${lesson.title} ${lesson.description} ${lesson.group} ${lesson.text}`.toLocaleLowerCase("fr").includes(needle));
  const groups = [...new Set(shown.map(lesson => lesson.group))];
  nav.innerHTML = groups.map(group => `<section class="nav-group"><div class="nav-group-title">${escapeHtml(group)}</div>${shown.filter(lesson => lesson.group === group).map(lesson => `<a class="nav-item ${lesson.id === currentId ? "active" : ""}" href="?lesson=${encodeURIComponent(lesson.id)}" data-lesson="${escapeHtml(lesson.id)}"><span class="nav-number">${escapeHtml(lesson.id)}</span><span class="nav-title">${escapeHtml(lesson.title)}</span><span class="nav-status ${escapeHtml(lesson.state || "pending")}" title="${escapeHtml(lesson.status)}" aria-label="${escapeHtml(lesson.status)}"></span></a>`).join("")}</section>`).join("") || '<div class="no-results">Aucun chapitre trouvé.</div>';
}

function renderToc(headings) {
  const useful = headings.filter(item => item.level === 2 || item.level === 3);
  toc.innerHTML = useful.length ? useful.map(item => `<a class="toc-h${item.level}" href="#${item.id}">${inlineMarkdown(item.title)}</a>`).join("") : '<span class="toc-empty">Aucune section disponible.</span>';
}

function showLesson(id, initial = false) {
  const lesson = lessons.find(item => item.id === id) || lessons[0];
  if (!lesson) return;
  currentId = lesson.id;
  const firstHeading = lesson.text.match(/^\s*#\s+(.+)\r?\n/);
  const body = firstHeading && slugify(firstHeading[1]) === slugify(lesson.title)
    ? lesson.text.slice(firstHeading[0].length)
    : lesson.text;
  const rendered = renderMarkdown(body);
  article.innerHTML = `<div class="lesson-meta"><span class="chapter-number">${escapeHtml(lesson.id)}</span><span class="lesson-group">${escapeHtml(lesson.group)}</span><span class="lesson-state ${escapeHtml(lesson.state || "pending")}">${escapeHtml(lesson.status)}</span></div><h1>${escapeHtml(lesson.title)}</h1><p class="lesson-description">${escapeHtml(lesson.description)}</p><div class="markdown-body">${rendered.html}</div>`;
  crumb.textContent = lesson.title;
  renderToc(rendered.headings);
  renderNav(search.value);
  if (new URLSearchParams(location.search).get("lesson") !== lesson.id) history.replaceState(null, "", `?lesson=${encodeURIComponent(lesson.id)}`);
  article.querySelectorAll("[data-copy]").forEach(button => button.addEventListener("click", async () => {
    const code = button.closest(".code-block")?.querySelector("pre code")?.textContent || "";
    try { await navigator.clipboard.writeText(code); button.textContent = "Copié"; setTimeout(() => button.textContent = "Copier", 1400); }
    catch { button.textContent = "Copie indisponible"; setTimeout(() => button.textContent = "Copier", 1800); }
  }));
  article.focus({ preventScroll: true });
  if (initial && location.hash) {
    document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({block:"start"});
  } else if (!initial || lesson.id !== "00") {
    document.querySelector("#lesson-content").scrollIntoView({ behavior: initial ? "instant" : "smooth", block: "start" });
  }
  closeMenu();
}

function closeMenu() { sidebar.classList.remove("open"); scrim.classList.remove("visible"); menuToggle.setAttribute("aria-expanded", "false"); }

async function init() {
  try {
    const indexResponse = await fetch("/content/index.json");
    if (!indexResponse.ok) throw new Error("index unavailable");
    const metadata = await indexResponse.json();
    lessons = await Promise.all(metadata.map(async item => {
      const response = await fetch(`/content/${encodeURIComponent(item.file)}`);
      if (!response.ok) throw new Error(`guide unavailable: ${item.file}`);
      return { ...item, text: await response.text() };
    }));
    renderNav();
    const requested = new URLSearchParams(location.search).get("lesson") || "00";
    showLesson(requested, true);
  } catch (error) {
    article.innerHTML = '<div class="empty-state"><strong>Les guides ne se chargent pas.</strong><p>Ouvrez le dépôt GitHub pour consulter les fichiers Markdown.</p></div>';
    nav.innerHTML = '<div class="no-results">Contenu indisponible.</div>';
  }
}

nav.addEventListener("click", event => {
  const link = event.target.closest("[data-lesson]");
  if (link) { event.preventDefault(); showLesson(link.dataset.lesson); }
});
search.addEventListener("input", () => renderNav(search.value));
document.querySelectorAll("[data-open-lesson]").forEach(button => button.addEventListener("click", () => showLesson(button.dataset.openLesson)));
document.querySelector("#start-button").addEventListener("click", event => { event.preventDefault(); showLesson("00"); });
menuToggle.addEventListener("click", () => { const open = !sidebar.classList.contains("open"); sidebar.classList.toggle("open", open); scrim.classList.toggle("visible", open); menuToggle.setAttribute("aria-expanded", String(open)); });
scrim.addEventListener("click", closeMenu);
document.addEventListener("keydown", event => { if (event.key === "/" && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) { event.preventDefault(); search.focus(); } if (event.key === "Escape") closeMenu(); });
init();
