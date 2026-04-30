const DATA_URL = new URL("data/links.json", window.location.href);

const state = {
  links: [],
  filtered: [],
  sourceUrl: "https://bhagwatpraptisandeshdarshan.com/sitemap/",
  generatedAt: null
};

const elements = {
  sourceLink: document.querySelector("#sourceLink"),
  totalLinks: document.querySelector("#totalLinks"),
  visibleLinks: document.querySelector("#visibleLinks"),
  lastUpdated: document.querySelector("#lastUpdated"),
  searchInput: document.querySelector("#searchInput"),
  sortSelect: document.querySelector("#sortSelect"),
  copyButton: document.querySelector("#copyButton"),
  statusLine: document.querySelector("#statusLine"),
  linkGrid: document.querySelector("#linkGrid"),
  emptyState: document.querySelector("#emptyState")
};

async function loadLinks() {
  try {
    const response = await fetch(`${DATA_URL.href}?v=${Date.now()}`, {
      headers: { Accept: "application/json" }
    });

    if (!response.ok) {
      throw new Error(`Data request failed: ${response.status}`);
    }

    const data = await response.json();
    state.sourceUrl = data.sourceUrl || state.sourceUrl;
    state.generatedAt = data.generatedAt || null;
    state.links = Array.isArray(data.links)
      ? data.links.map(normalizeLink).filter(Boolean)
      : [];

    elements.sourceLink.href = state.sourceUrl;
    elements.sourceLink.textContent = new URL(state.sourceUrl).host + new URL(state.sourceUrl).pathname;

    applyFilters();
  } catch (error) {
    elements.statusLine.textContent =
      "Data load nahi ho paya. GitHub Pages par deploy hone ke baad data/links.json check karein.";
    elements.lastUpdated.textContent = "Not available";
    elements.emptyState.hidden = false;
    console.error(error);
  }
}

function normalizeLink(item, index) {
  if (!item || !item.url) return null;

  try {
    const url = new URL(item.url);
    return {
      title: String(item.title || titleFromUrl(url)).trim(),
      url: url.href,
      path: item.path || url.pathname || "/",
      host: item.host || url.host,
      order: Number.isFinite(item.order) ? item.order : index
    };
  } catch {
    return null;
  }
}

function titleFromUrl(url) {
  const cleanPath = decodeURIComponent(url.pathname.replace(/\/$/, ""));
  const lastPart = cleanPath.split("/").filter(Boolean).pop();
  return lastPart ? lastPart.replace(/[-_]+/g, " ") : url.host;
}

function applyFilters() {
  const query = elements.searchInput.value.trim().toLowerCase();
  const sortMode = elements.sortSelect.value;

  state.filtered = state.links.filter((link) => {
    const haystack = `${link.title} ${link.url} ${link.path}`.toLowerCase();
    return haystack.includes(query);
  });

  if (sortMode === "title") {
    state.filtered.sort((a, b) => a.title.localeCompare(b.title, "hi"));
  } else if (sortMode === "url") {
    state.filtered.sort((a, b) => a.url.localeCompare(b.url));
  } else {
    state.filtered.sort((a, b) => a.order - b.order);
  }

  render();
}

function render() {
  elements.totalLinks.textContent = state.links.length.toLocaleString("en-IN");
  elements.visibleLinks.textContent = state.filtered.length.toLocaleString("en-IN");
  elements.lastUpdated.textContent = formatDate(state.generatedAt);

  const query = elements.searchInput.value.trim();
  if (!state.links.length) {
    elements.statusLine.textContent = "Sitemap data abhi generate nahi hua hai.";
  } else if (query && !state.filtered.length) {
    elements.statusLine.textContent = `"${query}" ke liye koi link nahi mila.`;
  } else if (query) {
    elements.statusLine.textContent = `${state.filtered.length} matching links mil gaye.`;
  } else {
    elements.statusLine.textContent = "Saare sitemap links neeche listed hain.";
  }

  elements.emptyState.hidden = state.filtered.length > 0 || state.links.length > 0;
  elements.linkGrid.innerHTML = state.filtered.map(renderCard).join("");
}

function renderCard(link) {
  return `
    <article class="link-card">
      <div>
        <a href="${escapeAttribute(link.url)}">${escapeHtml(link.title)}</a>
        <p class="url-line">${escapeHtml(link.url)}</p>
      </div>
      <span class="path-pill">${escapeHtml(link.path || link.host)}</span>
    </article>
  `;
}

function formatDate(value) {
  if (!value) return "Pending first sync";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Pending first sync";

  return new Intl.DateTimeFormat("hi-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(date);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll("`", "&#096;");
}

async function copyVisibleLinks() {
  const text = state.filtered.map((link) => `${link.title}\n${link.url}`).join("\n\n");

  if (!text) {
    elements.statusLine.textContent = "Copy karne ke liye koi visible link nahi hai.";
    return;
  }

  try {
    await navigator.clipboard.writeText(text);
    elements.statusLine.textContent = "Visible links clipboard me copy ho gaye.";
  } catch {
    elements.statusLine.textContent = "Clipboard permission nahi mili. Browser se manually select karke copy karein.";
  }
}

elements.searchInput.addEventListener("input", applyFilters);
elements.sortSelect.addEventListener("change", applyFilters);
elements.copyButton.addEventListener("click", copyVisibleLinks);

loadLinks();
