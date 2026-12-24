const STORAGE_KEYS = {
  config: "jephta-cloud.config",
  session: "jephta-cloud.session"
};
const DEFAULT_BUCKET = "documents";

const elements = {
  authScreen: document.querySelector("#auth-screen"),
  documentsScreen: document.querySelector("#documents-screen"),
  connectionPanel: document.querySelector("#connection-panel"),
  accountPanel: document.querySelector("#account-panel"),
  connectionForm: document.querySelector("#connection-form"),
  projectUrl: document.querySelector("#project-url"),
  publicKey: document.querySelector("#public-key"),
  setupMessage: document.querySelector("#setup-message"),
  authForm: document.querySelector("#auth-form"),
  authTitle: document.querySelector("#account-title"),
  authModeButton: document.querySelector("#account-mode-button"),
  authSubmit: document.querySelector("#auth-submit"),
  authMessage: document.querySelector("#auth-message"),
  changeConnection: document.querySelector("#change-connection"),
  accountEmail: document.querySelector("#account-email"),
  signOutButton: document.querySelector("#sign-out-button"),
  filePicker: document.querySelector("#file-picker"),
  uploadZone: document.querySelector("#upload-zone"),
  searchInput: document.querySelector("#search-input"),
  documentCount: document.querySelector("#document-count"),
  documentList: document.querySelector("#document-list"),
  libraryMessage: document.querySelector("#library-message"),
  installButton: document.querySelector("#install-button")
};

let config = readStored(STORAGE_KEYS.config) || window.JEPHTA_CLOUD_CONFIG;
let session = readStored(STORAGE_KEYS.session);
let documents = [];
let isSignUp = false;
let deferredInstallPrompt = null;

function readStored(key) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : null;
  } catch (error) {
    console.error(`Unable to read ${key} from local storage.`, error);
    return null;
  }
}

function saveStored(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    throw new Error("This browser could not save your app settings. Check your browser's storage settings and try again.");
  }
}

function removeStored(key) {
  try {
    localStorage.removeItem(key);
  } catch (error) {
    throw new Error("This browser could not clear your saved app session.");
  }
}

function setMessage(element, message, kind) {
  element.textContent = message;
  if (kind) element.dataset.kind = kind;
  else delete element.dataset.kind;
}

function setBusy(button, busy, busyText, defaultText) {
  button.disabled = busy;
  button.textContent = busy ? busyText : defaultText;
}

function validConfig(candidate) {
  if (!candidate || typeof candidate.url !== "string" || typeof candidate.key !== "string") return false;
  try {
    const url = new URL(candidate.url);
    const secureOrigin = url.protocol === "https:"
      || (url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1"));
    return secureOrigin && candidate.key.trim().length > 0;
  } catch {
    return false;
  }
}

function apiUrl(path) {
  return `${config.url.replace(/\/+$/, "")}${path}`;
}

async function request(path, options = {}, token) {
  const headers = new Headers(options.headers || {});
  headers.set("apikey", config.key);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(apiUrl(path), { ...options, headers });
  if (!response.ok) {
    let detail = "";
    try {
      const body = await response.json();
      detail = body.msg || body.message || body.error_description || body.error || "";
    } catch {
      detail = "";
    }
    throw new Error(detail || `Request failed (${response.status}). Please try again.`);
  }
  if (response.status === 204) return null;
  const contentType = response.headers.get("content-type") || "";
  return contentType.includes("application/json") ? response.json() : response;
}

function persistSession(value) {
  session = value;
  saveStored(STORAGE_KEYS.session, value);
}

async function validAccessToken() {
  if (!session || !session.access_token || !session.refresh_token) return null;
  if (session.expires_at && session.expires_at > Math.floor(Date.now() / 1000) + 60) {
    return session.access_token;
  }
  const refreshed = await request("/auth/v1/token?grant_type=refresh_token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token: session.refresh_token })
  });
  persistSession({
    ...refreshed,
    expires_at: refreshed.expires_at || Math.floor(Date.now() / 1000) + (refreshed.expires_in || 3600)
  });
  return session.access_token;
}

function userId() {
  return session && session.user && session.user.id;
}

function objectPath(name) {
  return `${userId()}/${name}`.split("/").map(encodeURIComponent).join("/");
}

function showAuth() {
  elements.authScreen.hidden = false;
  elements.documentsScreen.hidden = true;
  elements.connectionPanel.hidden = Boolean(config && validConfig(config));
  elements.accountPanel.hidden = !elements.connectionPanel.hidden;
  if (config && validConfig(config)) elements.projectUrl.value = config.url;
}

function showLibrary() {
  elements.authScreen.hidden = true;
  elements.documentsScreen.hidden = false;
  elements.accountEmail.textContent = session.user.email || "";
}

function fileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unitIndex]}`;
}

function formattedDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
}

function fileSymbol() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M6 3.75h8l4 4v12.5H6V3.75Z M14 4v4h4 M9 13h6 M9 16.5h6");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.5");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

function actionSymbol(kind) {
  const paths = {
    download: "M12 4v10m0 0 4-4m-4 4-4-4M5 16v4h14v-4",
    delete: "M4.5 7h15M9 7V4.5h6V7m2 0-.8 12H7.8L7 7m3 3v6m4-6v6"
  };
  const svg = fileSymbol();
  svg.firstChild.setAttribute("d", paths[kind]);
  return svg;
}

function renderDocuments() {
  const query = elements.searchInput.value.trim().toLocaleLowerCase();
  const filtered = documents.filter(item => item.name.toLocaleLowerCase().includes(query));
  elements.documentCount.textContent = String(documents.length);
  elements.documentList.replaceChildren();

  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const title = document.createElement("strong");
    const description = document.createElement("span");
    title.textContent = documents.length === 0 ? "Your library is ready for its first file" : "No files match that search";
    description.textContent = documents.length === 0
      ? "Upload a document above and it will appear here."
      : "Try searching with a different name.";
    empty.append(title, description);
    elements.documentList.append(empty);
    return;
  }

  for (const item of filtered) {
    const row = document.createElement("article");
    row.className = "document-row";
    const icon = document.createElement("span");
    icon.className = "file-icon";
    icon.append(fileSymbol());
    const info = document.createElement("div");
    info.className = "file-info";
    const name = document.createElement("p");
    name.className = "file-name";
    name.textContent = item.name;
    name.title = item.name;
    const meta = document.createElement("p");
    meta.className = "file-meta";
    const details = [fileSize(item.metadata && item.metadata.size), formattedDate(item.created_at || item.updated_at)]
      .filter(Boolean);
    meta.textContent = details.join(" · ");
    info.append(name, meta);

    const actions = document.createElement("div");
    actions.className = "file-actions";
    const download = createActionButton("Download", "download", () => downloadDocument(item));
    const remove = createActionButton("Delete", "delete", () => deleteDocument(item, remove));
    actions.append(download, remove);
    row.append(icon, info, actions);
    elements.documentList.append(row);
  }
}

function createActionButton(label, kind, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "icon-button";
  button.setAttribute("aria-label", `${label} ${label === "Delete" ? "file" : "document"}`);
  button.title = label;
  button.append(actionSymbol(kind));
  button.addEventListener("click", handler);
  return button;
}

async function listDocuments() {
  setMessage(elements.libraryMessage, "Loading your files…");
  const token = await validAccessToken();
  if (!token) throw new Error("Your session has expired. Please sign in again.");
  const bucket = encodeURIComponent(config.bucket || DEFAULT_BUCKET);
  const result = await request(`/storage/v1/object/list/${bucket}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prefix: `${userId()}/`,
      limit: 100,
      offset: 0,
      sortBy: { column: "created_at", order: "desc" }
    })
  }, token);
  documents = (Array.isArray(result) ? result : [])
    .filter(item => item && item.name && item.name !== ".emptyFolderPlaceholder")
    .map(item => ({ ...item, name: item.name.split("/").pop() }))
    .sort((a, b) => new Date(b.created_at || b.updated_at || 0) - new Date(a.created_at || a.updated_at || 0));
  setMessage(elements.libraryMessage, "");
  renderDocuments();
}

function reportLibraryError(error) {
  if (error.message.includes("session has expired")) {
    session = null;
    removeStored(STORAGE_KEYS.session);
    showAuth();
    setMessage(elements.authMessage, error.message, "error");
    return;
  }
  setMessage(elements.libraryMessage, error.message, "error");
}

async function uploadFiles(fileList) {
  const files = Array.from(fileList || []);
  if (files.length === 0) return;
  setMessage(elements.libraryMessage, `Uploading ${files.length} ${files.length === 1 ? "file" : "files"}…`);
  let uploaded = 0;
  for (const file of files) {
    try {
      const token = await validAccessToken();
      if (!token) throw new Error("Your session has expired. Please sign in again.");
      const safeName = file.name.replace(/[\\/\u0000-\u001f]/g, "_").trim() || "document";
      const storedName = `${crypto.randomUUID()}-${safeName}`;
      const bucket = encodeURIComponent(config.bucket || DEFAULT_BUCKET);
      await request(`/storage/v1/object/${bucket}/${objectPath(storedName)}`, {
        method: "POST",
        headers: {
          "Content-Type": file.type || "application/octet-stream",
          "x-upsert": "false"
        },
        body: file
      }, token);
      uploaded += 1;
    } catch (error) {
      reportLibraryError(error);
      return;
    }
  }
  setMessage(elements.libraryMessage, `Uploaded ${uploaded} ${uploaded === 1 ? "file" : "files"}.`, "success");
  try {
    await listDocuments();
  } catch (error) {
    reportLibraryError(error);
    return;
  }
  if (uploaded > 0) setMessage(elements.libraryMessage, `Uploaded ${uploaded} ${uploaded === 1 ? "file" : "files"}.`, "success");
}

async function downloadDocument(item) {
  try {
    const token = await validAccessToken();
    if (!token) throw new Error("Your session has expired. Please sign in again.");
    const bucket = encodeURIComponent(config.bucket || DEFAULT_BUCKET);
    const response = await request(`/storage/v1/object/authenticated/${bucket}/${objectPath(item.name)}`, {}, token);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = item.name;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    reportLibraryError(error);
  }
}

async function deleteDocument(item, button) {
  if (!window.confirm(`Delete "${item.name}" from your library? This can't be undone.`)) return;
  button.disabled = true;
  try {
    const token = await validAccessToken();
    if (!token) throw new Error("Your session has expired. Please sign in again.");
    const bucket = encodeURIComponent(config.bucket || DEFAULT_BUCKET);
    await request(`/storage/v1/object/${bucket}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: [objectPath(item.name)] })
    }, token);
    documents = documents.filter(documentItem => documentItem.name !== item.name);
    renderDocuments();
    setMessage(elements.libraryMessage, "Document deleted.", "success");
  } catch (error) {
    button.disabled = false;
    reportLibraryError(error);
  }
}

async function signOut() {
  let logoutError = null;
  try {
    const token = await validAccessToken();
    if (token) await request("/auth/v1/logout", { method: "POST" }, token);
  } catch (error) {
    logoutError = error;
  } finally {
    session = null;
    documents = [];
    removeStored(STORAGE_KEYS.session);
    showAuth();
  }
  if (logoutError) {
    setMessage(elements.authMessage, `Signed out on this device. The cloud session could not be revoked: ${logoutError.message}`, "error");
  }
}

elements.connectionForm.addEventListener("submit", event => {
  event.preventDefault();
  const url = elements.projectUrl.value.trim().replace(/\/+$/, "");
  const key = elements.publicKey.value.trim();
  const nextConfig = { url, key, bucket: DEFAULT_BUCKET };
  if (!validConfig(nextConfig)) {
    setMessage(elements.setupMessage, "Enter a valid HTTPS Supabase project URL and publishable key.", "error");
    return;
  }
  try {
    saveStored(STORAGE_KEYS.config, nextConfig);
    config = nextConfig;
    elements.publicKey.value = "";
    setMessage(elements.setupMessage, "");
    showAuth();
  } catch (error) {
    setMessage(elements.setupMessage, error.message, "error");
  }
});

elements.authModeButton.addEventListener("click", () => {
  isSignUp = !isSignUp;
  elements.authTitle.textContent = isSignUp ? "Create your account" : "Welcome back";
  elements.authModeButton.textContent = isSignUp ? "Sign in instead" : "Create account";
  elements.authSubmit.textContent = isSignUp ? "Create account" : "Sign in";
  document.querySelector("#password").autocomplete = isSignUp ? "new-password" : "current-password";
  setMessage(elements.authMessage, "");
});

elements.authForm.addEventListener("submit", async event => {
  event.preventDefault();
  const email = document.querySelector("#email").value.trim();
  const password = document.querySelector("#password").value;
  setMessage(elements.authMessage, "");
  setBusy(elements.authSubmit, true, isSignUp ? "Creating account…" : "Signing in…", isSignUp ? "Create account" : "Sign in");
  try {
    const result = await request(
      isSignUp ? "/auth/v1/signup" : "/auth/v1/token?grant_type=password",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      }
    );
    if (!result.access_token) {
      setMessage(elements.authMessage, "Check your email to confirm your account, then sign in.", "success");
      isSignUp = false;
      elements.authTitle.textContent = "Welcome back";
      elements.authModeButton.textContent = "Create account";
      elements.authSubmit.textContent = "Sign in";
      document.querySelector("#password").autocomplete = "current-password";
      return;
    }
    persistSession({
      ...result,
      expires_at: result.expires_at || Math.floor(Date.now() / 1000) + (result.expires_in || 3600)
    });
    showLibrary();
    try {
      await listDocuments();
    } catch (error) {
      reportLibraryError(error);
    }
  } catch (error) {
    setMessage(elements.authMessage, error.message, "error");
  } finally {
    setBusy(elements.authSubmit, false, "", isSignUp ? "Create account" : "Sign in");
  }
});

elements.changeConnection.addEventListener("click", () => {
  try {
    removeStored(STORAGE_KEYS.config);
    removeStored(STORAGE_KEYS.session);
    config = null;
    session = null;
    showAuth();
  } catch (error) {
    setMessage(elements.authMessage, error.message, "error");
  }
});

elements.signOutButton.addEventListener("click", async () => {
  elements.signOutButton.disabled = true;
  try {
    await signOut();
  } catch (error) {
    setMessage(elements.libraryMessage, error.message, "error");
  } finally {
    elements.signOutButton.disabled = false;
  }
});

elements.filePicker.addEventListener("change", async event => {
  await uploadFiles(event.target.files);
  event.target.value = "";
});

elements.searchInput.addEventListener("input", renderDocuments);

for (const eventName of ["dragenter", "dragover"]) {
  elements.uploadZone.addEventListener(eventName, event => {
    event.preventDefault();
    elements.uploadZone.classList.add("is-dragging");
  });
}
for (const eventName of ["dragleave", "drop"]) {
  elements.uploadZone.addEventListener(eventName, event => {
    event.preventDefault();
    elements.uploadZone.classList.remove("is-dragging");
  });
}
elements.uploadZone.addEventListener("drop", async event => uploadFiles(event.dataTransfer.files));

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  elements.installButton.hidden = false;
});
elements.installButton.addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  elements.installButton.hidden = true;
});
window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  elements.installButton.hidden = true;
});

async function start() {
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    try {
      await navigator.serviceWorker.register("./service-worker.js");
    } catch (error) {
      console.error("Could not register the offline app shell.", error);
    }
  }

  if (!validConfig(config)) {
    showAuth();
    return;
  }
  if (session) {
    try {
      if (await validAccessToken()) {
        showLibrary();
        try {
          await listDocuments();
        } catch (error) {
          reportLibraryError(error);
        }
        return;
      }
    } catch (error) {
      console.warn("The saved session could not be restored.", error);
      showAuth();
      setMessage(elements.authMessage, `Could not restore your session: ${error.message}`, "error");
      return;
    }
    try {
      session = null;
      removeStored(STORAGE_KEYS.session);
    } catch (error) {
      showAuth();
      setMessage(elements.authMessage, error.message, "error");
      return;
    }
  }
  showAuth();
}

start();
