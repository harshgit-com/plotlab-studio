import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore, collection, getDocs, getDocFromServer, query, where, doc, deleteDoc } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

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
async function loadCreatorListings() {
  if (!ownerReady || busy) return;
  busy = true;
  refresh.disabled = true;
  setStatus("Loading live creator listings…");
  try {
    const [projectSnap, callSnap] = await Promise.all([
      getDocs(query(collection(db,"creatorProjects"),where("status","in",["approved","pending_review"]))),
      getDocs(query(collection(db,"castingCalls"),where("status","in",["approved","pending_review"])))
    ]);
    const rows = [
      ...projectSnap.docs.map(s => ({id:s.id,type:"project",...s.data()})),
      ...callSnap.docs.map(s => ({id:s.id,type:"call",...s.data()}))
    ].sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
    count.textContent = rows.length + (rows.length === 1 ? " live listing" : " live listings");
    if (!rows.length) {
      list.innerHTML = '<div class="empty">No live creator projects or casting calls are listed right now.</div>';
      setStatus("Connected · no live creator listings.");
      return;
    }
    list.innerHTML = rows.map(item => {
      const isCall = item.type === "call";
      const detail = isCall
        ? '<p class="muted" style="margin:5px 0;font-size:11px"><b>Role:</b> '+esc(item.roleNeeded||"Not specified")+' · '+esc(item.city||"Location not specified")+'</p><p style="margin:8px 0;color:#d6d2cd;font-size:12px">'+esc(item.description||"No description provided.")+'</p><small class="muted">Shoot: '+esc(item.shootDate||"Not specified")+' · Apply by '+esc(item.deadline||"Not specified")+'</small>'
        : '<p class="muted" style="margin:5px 0;font-size:11px">'+esc(item.projectType||"Project")+' · '+esc(item.city||"Location not specified")+'</p><p style="margin:8px 0;color:#d6d2cd;font-size:12px;white-space:pre-wrap">'+esc(item.description||"No description provided.")+'</p><small class="muted">Looking for: '+esc(item.rolesNeeded||"Not specified")+'</small>';
      return '<article class="card" style="background:#0d0e10;padding:15px"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start"><div style="min-width:0;flex:1"><div class="catalogue-tags" style="margin-bottom:8px"><span>'+ (isCall ? "CASTING CALL" : "PROJECT") +'</span><span>'+(item.status === "pending_review" ? "Legacy pending" : "Live")+'</span></div><strong style="font-size:14px">'+esc(item.title||"Untitled listing")+'</strong>'+detail+'<small class="muted" style="display:block;margin-top:7px">Posted by '+esc(item.ownerName||"Creator")+' · '+esc(dateLabel(item.createdAt))+'</small><small class="muted" style="display:block;margin-top:4px">Listing ID: '+esc(item.id)+'</small></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" type="button" data-remove-listing="'+esc(item.id)+'" data-listing-type="'+item.type+'">Remove listing</button></div></div></article>';
    }).join("");
    list.querySelectorAll("[data-remove-listing]").forEach(button => button.addEventListener("click", async () => {
      const id = button.dataset.removeListing;
      const type = button.dataset.listingType;
      const collectionName = type === "call" ? "castingCalls" : "creatorProjects";
      const label = type === "call" ? "casting call" : "project";
      if (!id || !confirm("Remove this "+label+" from Creator Lab? This cannot be undone.")) return;
      list.querySelectorAll("button").forEach(b => b.disabled = true);
      try {
        const ref = doc(db,collectionName,id);
        await deleteDoc(ref);
        const verified = await getDocFromServer(ref);
        if (verified.exists()) throw new Error("The listing still exists after removal. Listing ID: "+id);
        setStatus("Verified on Firestore: "+label+" "+id+" removed.");
        busy = false;
        await loadCreatorListings();
      } catch (error) {
        console.error("[PlotLab Studio] Creator listing removal failed:",error);
        setStatus("Could not remove listing ("+(error.code||error.message||"unknown error")+"). Check Studio admin permissions and Firestore rules.",true);
        list.querySelectorAll("button").forEach(b => b.disabled = false);
      }
    }));
    setStatus("Connected · "+rows.length+" live creator listing"+(rows.length===1?"":"s")+". Review and remove unsuitable listings here.");
  } catch (error) {
    console.error("[PlotLab Studio] Creator listings load failed:",error);
    list.innerHTML = '<div class="empty">Could not load creator listings. Check Firestore read rules for the verified Studio owner.</div>';
    count.textContent = "Unavailable";
    setStatus("Could not read creatorProjects / castingCalls ("+(error.code||error.message||"unknown error")+").",true);
  } finally {
    busy = false;
    refresh.disabled = !ownerReady;
  }
}
refresh?.addEventListener("click",loadCreatorListings);
onAuthStateChanged(auth,async user => {
  ownerReady = false;
  if (!user) { setStatus("Sign in as the authorised PlotLab owner to review creator listings."); return; }
  try {
    await user.getIdToken(true);
    const token = await user.getIdTokenResult();
    if (user.email !== OWNER_EMAIL || !user.emailVerified || token.claims?.firebase?.sign_in_provider !== "google.com") {
      setStatus("Creator listing moderation is restricted to the verified PlotLab owner account.",true);
      return;
    }
    ownerReady = true;
    await loadCreatorListings();
  } catch (error) {
    setStatus("Could not verify Studio owner session: "+(error.message||"unknown error"),true);
  }
});
