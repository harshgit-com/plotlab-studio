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
async function loadPendingCreatorListings() {
  if (!ownerReady || busy) return;
  busy = true;
  refresh.disabled = true;
  setStatus("Loading creator submissions awaiting review…");
  try {
    const [projectSnap, callSnap] = await Promise.all([
      getDocs(query(collection(db,"creatorProjects"),where("status","==","pending_review"))),
      getDocs(query(collection(db,"castingCalls"),where("status","==","pending_review")))
    ]);
    const rows = [
      ...projectSnap.docs.map(s => ({id:s.id,type:"project",...s.data()})),
      ...callSnap.docs.map(s => ({id:s.id,type:"call",...s.data()}))
    ].sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
    count.textContent = rows.length + (rows.length === 1 ? " pending" : " pending");
    if (!rows.length) {
      list.innerHTML = '<div class="empty">No creator projects or casting calls are waiting for review.</div>';
      setStatus("Connected · review queue is clear.");
      return;
    }
    list.innerHTML = rows.map(item => {
      const isCall = item.type === "call";
      const detail = isCall
        ? '<p class="muted" style="margin:5px 0;font-size:11px"><b>Role:</b> '+esc(item.roleNeeded||"Not specified")+' · '+esc(item.city||"Location not specified")+'</p><p style="margin:8px 0;color:#d6d2cd;font-size:12px">'+esc(item.description||"No description provided.")+'</p><small class="muted">Shoot: '+esc(item.shootDate||"Not specified")+' · Apply by '+esc(item.deadline||"Not specified")+'</small>'
        : '<p class="muted" style="margin:5px 0;font-size:11px">'+esc(item.projectType||"Project")+' · '+esc(item.city||"Location not specified")+'</p><p style="margin:8px 0;color:#d6d2cd;font-size:12px;white-space:pre-wrap">'+esc(item.description||"No description provided.")+'</p><small class="muted">Looking for: '+esc(item.rolesNeeded||"Not specified")+'</small>';
      return '<article class="card" style="background:#0d0e10;padding:15px"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start"><div style="min-width:0;flex:1"><div class="catalogue-tags" style="margin-bottom:8px"><span>'+ (isCall ? "CASTING CALL" : "PROJECT") +'</span><span>Pending review</span></div><strong style="font-size:14px">'+esc(item.title||"Untitled listing")+'</strong>'+detail+'<small class="muted" style="display:block;margin-top:7px">Submitted by '+esc(item.ownerName||"Creator")+' · '+esc(dateLabel(item.createdAt))+'</small><small class="muted" style="display:block;margin-top:4px">Listing ID: '+esc(item.id)+'</small></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" type="button" data-listing-action="approve" data-listing-id="'+esc(item.id)+'" data-listing-type="'+item.type+'">Approve</button><button class="btn" type="button" data-listing-action="reject" data-listing-id="'+esc(item.id)+'" data-listing-type="'+item.type+'">Reject</button></div></div></article>';
    }).join("");
    list.querySelectorAll("[data-listing-action]").forEach(button => button.addEventListener("click", async () => {
      const id = button.dataset.listingId;
      const type = button.dataset.listingType;
      const action = button.dataset.listingAction;
      const collectionName = type === "call" ? "castingCalls" : "creatorProjects";
      const label = type === "call" ? "casting call" : "project";
      if (!id || !["approve","reject"].includes(action)) return;
      if (!confirm("Are you sure you want to "+action+" this "+label+"?")) return;
      list.querySelectorAll("button").forEach(b => b.disabled = true);
      try {
        const ref = doc(db,collectionName,id);
        const update = {
          status: action === "approve" ? "approved" : "rejected",
          updatedAt: serverTimestamp(),
          reviewedAt: serverTimestamp(),
          reviewedBy: auth.currentUser?.email || OWNER_EMAIL
        };
        if (action === "approve") update.approvedAt = serverTimestamp();
        else update.rejectedAt = serverTimestamp();
        await updateDoc(ref,update);
        const verified = await getDocFromServer(ref);
        const savedStatus = verified.exists() ? verified.data().status : null;
        const expectedStatus = action === "approve" ? "approved" : "rejected";
        if (savedStatus !== expectedStatus) throw new Error("Write completed but server read-back returned "+(savedStatus||"missing")+". Listing ID: "+id);
        setStatus("Verified on Firestore: "+label+" "+id+" is "+savedStatus+".");
        busy = false;
        await loadPendingCreatorListings();
      } catch (error) {
        console.error("[PlotLab Studio] Creator listing review failed:",error);
        setStatus("Could not "+action+" listing ("+(error.code||error.message||"unknown error")+"). Check Studio permissions and Firestore rules.",true);
        list.querySelectorAll("button").forEach(b => b.disabled = false);
      }
    }));
    setStatus("Connected · "+rows.length+" creator listing"+(rows.length===1?"":"s")+" awaiting review.");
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
refresh?.addEventListener("click",loadPendingCreatorListings);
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
    await loadPendingCreatorListings();
  } catch (error) {
    setStatus("Could not verify Studio owner session: "+(error.message||"unknown error"),true);
  }
});
