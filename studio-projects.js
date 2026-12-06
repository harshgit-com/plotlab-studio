import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore, collection, getDocs, getDocFromServer, query, where, doc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const OWNER_EMAIL = "plotlab29@gmail.com";
const firebaseConfig = {
  apiKey: "AIzaSyDpZnZP7WxtspEIbpODiyeO7k_YugO62WQ",
  authDomain: "plotlab-22f4b.firebaseapp.com",
  projectId: "plotlab-22f4b",
  storageBucket: "plotlab-22f4b.firebasestorage.app",
  messagingSenderId: "780600065112",
  appId: "1:780600065112:web:9a8722a1a6afe795a59e2d"
};
const app = getApps().find(x => x.name === "plotlab-studio-auth") || initializeApp(firebaseConfig, "plotlab-studio-auth");
const auth = getAuth(app);
const db = getFirestore(app);
const list = document.getElementById("studioProjectApprovalList");
const status = document.getElementById("studioProjectApprovalStatus");
const count = document.getElementById("studioProjectPendingCount");
const refresh = document.getElementById("refreshStudioProjects");
let ownerReady = false;
let busy = false;

function esc(value) {
  return String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
}
function dateLabel(value) {
  const date = value?.toDate ? value.toDate() : value?.seconds ? new Date(value.seconds * 1000) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleString() : "Date unavailable";
}
function setStatus(message, isError=false) {
  status.textContent = message;
  status.style.color = isError ? "#f28b8b" : "";
}
async function loadPendingProjects() {
  if (!ownerReady || busy) return;
  busy = true;
  refresh.disabled = true;
  setStatus("Loading projects awaiting review…");
  try {
    const pending = await getDocs(query(collection(db,"creatorProjects"),where("status","==","pending_review")));
    const rows = pending.docs.map(s => ({id:s.id,...s.data()})).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
    count.textContent = rows.length + (rows.length === 1 ? " pending" : " pending");
    if (!rows.length) {
      list.innerHTML = '<div class="empty">No projects are waiting for approval.</div>';
      setStatus("Connected · no pending creator projects.");
      return;
    }
    list.innerHTML = rows.map(p => `
      <article class="card" style="background:#0d0e10;padding:15px">
        <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start">
          <div style="min-width:0;flex:1">
            <strong style="font-size:14px">${esc(p.title || "Untitled project")}</strong>
            <p class="muted" style="margin:5px 0;font-size:11px">${esc(p.projectType || "Project")} · ${esc(p.city || "Location not specified")}</p>
            <p style="margin:8px 0;color:#d6d2cd;font-size:12px;white-space:pre-wrap">${esc(p.description || "No description provided.")}</p>
            <small class="muted">Submitted by ${esc(p.ownerName || "Creator")} · ${esc(dateLabel(p.createdAt))}</small><small class="muted" style="display:block;margin-top:4px">Project ID: ${esc(p.id)}</small>
            <div class="catalogue-tags" style="margin-top:9px"><span>Looking for: ${esc(p.rolesNeeded || "Not specified")}</span><span>Pending review</span></div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn primary" type="button" data-project-action="approve" data-project-id="${esc(p.id)}">Approve</button>
            <button class="btn" type="button" data-project-action="reject" data-project-id="${esc(p.id)}">Reject</button>
          </div>
        </div>
      </article>`).join("");
    list.querySelectorAll("[data-project-action]").forEach(button => button.addEventListener("click", async () => {
      const id = button.dataset.projectId;
      const action = button.dataset.projectAction;
      const label = action === "approve" ? "approve" : "reject";
      if (!id || !confirm("Are you sure you want to " + label + " this project?")) return;
      const siblings = list.querySelectorAll("button");
      siblings.forEach(b => b.disabled = true);
      try {
        // Keep this update aligned with firestore.rules:
        // the verified admin may change only status and updatedAt.
        const update = {
          status: action === "approve" ? "approved" : "rejected",
          updatedAt: serverTimestamp()
        };
        const projectRef = doc(db,"creatorProjects",id);
        await updateDoc(projectRef, update);
        const verified = await getDocFromServer(projectRef);
        const savedStatus = verified.exists() ? verified.data().status : null;
        const expectedStatus = action === "approve" ? "approved" : "rejected";
        if (savedStatus !== expectedStatus) throw new Error("Write completed but server read-back returned status: " + (savedStatus || "missing") + ". Project ID: " + id);
        setStatus("Verified on Firestore: project " + id + " is " + savedStatus + ".");
        busy = false;
        await loadPendingProjects();
      } catch (error) {
        console.error("[PlotLab Studio] Project moderation failed:",error);
        setStatus("Could not update project (" + (error.code || error.message || "unknown error") + "). Check Firestore rules allow the verified Studio owner to update creatorProjects.",true);
        siblings.forEach(b => b.disabled = false);
      }
    }));
    setStatus("Connected · " + rows.length + " project" + (rows.length === 1 ? "" : "s") + " awaiting review.");
  } catch (error) {
    console.error("[PlotLab Studio] Pending projects load failed:",error);
    list.innerHTML = '<div class="empty">Could not load pending projects. Check Firestore read rules for the verified Studio owner.</div>';
    count.textContent = "Unavailable";
    setStatus("Could not read creatorProjects (" + (error.code || error.message || "unknown error") + ").",true);
  } finally {
    busy = false;
    refresh.disabled = !ownerReady;
  }
}
refresh?.addEventListener("click",loadPendingProjects);
onAuthStateChanged(auth,async user => {
  ownerReady = false;
  if (!user) { setStatus("Sign in as the authorised PlotLab owner to review projects."); return; }
  try {
    await user.getIdToken(true);
    const token = await user.getIdTokenResult();
    if (user.email !== OWNER_EMAIL || !user.emailVerified || token.claims?.firebase?.sign_in_provider !== "google.com") {
      setStatus("Project approvals are restricted to the verified PlotLab owner account.",true);
      return;
    }
    ownerReady = true;
    await loadPendingProjects();
  } catch (error) {
    setStatus("Could not verify Studio owner session: " + (error.message || "unknown error"),true);
  }
});
