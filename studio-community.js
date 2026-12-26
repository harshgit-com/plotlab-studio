import {getApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {getAuth,onAuthStateChanged} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {getFirestore,collection,getDocs,getDoc,addDoc,deleteDoc,doc,onSnapshot,serverTimestamp,updateDoc} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const OWNER_EMAIL="plotlab29@gmail.com";
const app=getApp("plotlab-studio-auth");
const auth=getAuth(app),db=getFirestore(app),$=id=>document.getElementById(id);
let currentUser=null,notificationUnsub=null,notifications=[];
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateLabel=value=>value?.toDate?value.toDate().toLocaleString():value?.seconds?new Date(value.seconds*1000).toLocaleString():"Date unavailable";
function status(message){$("communityStatus").textContent=message;}
async function audit(action,target,changes={}){if(!currentUser)return;await addDoc(collection(db,"adminActivity"),{action,target:String(target||"Community"),changes,actor:currentUser.email,createdAt:serverTimestamp()});}

async function loadReviews(){
 const host=$("studioReviewList");
 try{
  const snap=await getDocs(collection(db,"reviews"));
  const rows=snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
  $("reviewCount").textContent=rows.length+" total";
  host.innerHTML=rows.length?rows.map(r=>{
   const stars=Math.max(0,Math.min(5,Number(r.stars)||0));
   return '<article class="card" style="padding:13px;background:#0d0e10"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><b style="font-size:12px">'+esc(r.movieTitle||"Unknown movie")+'</b><span style="color:#ffc36a;letter-spacing:2px">'+("★".repeat(stars))+("☆".repeat(5-stars))+'</span></div><p style="font-size:12px;line-height:1.6;color:#d5d5d5;white-space:pre-wrap;overflow-wrap:anywhere;margin:9px 0">'+esc(r.text||"")+'</p><div style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap"><small class="muted">'+esc(r.name||"Guest reviewer")+" · "+esc(dateLabel(r.createdAt))+'</small><button class="btn" type="button" data-delete-review="'+esc(r.id)+'" style="border-color:#63302b;color:#ff9a86">Delete review</button></div></article>';
  }).join(""):'<div class="empty">No community reviews yet.</div>';
  host.querySelectorAll("[data-delete-review]").forEach(button=>button.addEventListener("click",async()=>{
   if(!confirm("Permanently delete this public review?"))return;
   button.disabled=true;
   try{await deleteDoc(doc(db,"reviews",button.dataset.deleteReview));await audit("Review deleted",button.dataset.deleteReview);status("Review deleted.");await loadReviews();}
   catch(error){button.disabled=false;status("Review deletion failed: "+(error.code||error.message));}
  }));
 }catch(error){host.innerHTML='<div class="empty">Could not load reviews: '+esc(error.code||error.message)+'</div>';throw error;}
}
function renderNotifications(){
 const host=$("studioNotificationList"),rows=[...notifications].sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0)).slice(0,60);
 $("notificationCount").textContent=rows.length+" shown";
 host.innerHTML=rows.length?rows.map(n=>'<article class="card" style="padding:13px;background:#0d0e10"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><b style="font-size:12px">'+esc(n.title||"Announcement")+'</b><span class="pill '+(n.active===false?"red":"green")+'">'+(n.active===false?"Archived":"Published")+'</span></div><p style="font-size:12px;color:#c4c4c4;margin:8px 0;white-space:pre-wrap">'+esc(n.message||"")+'</p><div style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap"><small class="muted">'+esc((n.audience||"all").toUpperCase())+" · "+esc(dateLabel(n.createdAt))+'</small><div style="display:flex;gap:7px"><button class="btn" type="button" data-toggle-notification="'+esc(n.id)+'">'+(n.active===false?"Republish":"Archive")+'</button><button class="btn" type="button" data-delete-notification="'+esc(n.id)+'">Delete</button></div></div></article>').join(""):'<div class="empty">No notifications have been published.</div>';
 host.querySelectorAll("[data-toggle-notification]").forEach(button=>button.addEventListener("click",async()=>{
  button.disabled=true;const item=notifications.find(n=>n.id===button.dataset.toggleNotification);if(!item)return;
  try{await updateDoc(doc(db,"notifications",item.id),{active:item.active===false,updatedAt:serverTimestamp()});await audit(item.active===false?"Notification republished":"Notification archived",item.id);status(item.active===false?"Notification republished to the live feed.":"Notification archived from the live feed.");}
  catch(error){button.disabled=false;status("Notification update failed: "+(error.code||error.message));}
 }));
 host.querySelectorAll("[data-delete-notification]").forEach(button=>button.addEventListener("click",async()=>{
  if(!confirm("Permanently delete this notification for every user?"))return;
  button.disabled=true;
  try{await deleteDoc(doc(db,"notifications",button.dataset.deleteNotification));await audit("Notification deleted",button.dataset.deleteNotification);status("Notification permanently deleted.");}
  catch(error){button.disabled=false;status("Notification deletion failed: "+(error.code||error.message));}
 }));
}
function startNotificationFeed(){
 if(notificationUnsub)notificationUnsub();
 notificationUnsub=onSnapshot(collection(db,"notifications"),snap=>{
  notifications=snap.docs.map(d=>({id:d.id,...d.data()}));renderNotifications();
 },error=>{status("Notification feed failed: "+(error.code||error.message));console.error("[PlotLab Studio] Notification feed failed",error);});
}
async function refresh(){status("Refreshing reviews and notification feed…");const results=await Promise.allSettled([loadReviews()]);status(results.some(x=>x.status==="rejected")?"Reviews could not load. Notification feed remains live.":"Connected · Studio and PlotLab are using the same live notification feed.");}
$("communityRefresh").addEventListener("click",refresh);
$("studioNotificationForm").addEventListener("submit",async event=>{
 event.preventDefault();
 if(!currentUser){status("Sign in with the authorised owner account first.");return;}
 const title=$("studioNotificationTitle").value.trim(),message=$("studioNotificationMessage").value.trim(),audience=$("studioNotificationAudience").value;
 if(!title||!message)return;
 const button=$("studioPublishNotification");button.disabled=true;
 try{
  const claims=(await currentUser.getIdTokenResult(true)).claims||{};
  if(app.options.projectId!=="plotlab-22f4b"||claims.email!==OWNER_EMAIL||claims.email_verified!==true||claims.firebase?.sign_in_provider!=="google.com")throw new Error("The verified PlotLab owner session is required.");
  const ref=await addDoc(collection(db,"notifications"),{title,message,audience,active:true,createdAt:serverTimestamp(),createdBy:currentUser.email});
  const verify=await getDoc(ref);if(!verify.exists())throw new Error("The saved notification could not be read back from PlotLab Firestore.");
  try{await audit("Notification published",ref.id,{title,audience});}catch(error){console.warn("Notification audit log failed",error);}
  event.target.reset();status("Published and verified in shared PlotLab feed · "+ref.id);
 }catch(error){console.error("[PlotLab Studio] Publish failed",error);status("Notification publish failed: "+(error.code||error.message));}
 finally{button.disabled=false;}
});
onAuthStateChanged(auth,async user=>{
 if(!user){currentUser=null;if(notificationUnsub){notificationUnsub();notificationUnsub=null;}notifications=[];renderNotifications();return;}
 try{
  await user.getIdToken(true);const claims=(await user.getIdTokenResult()).claims||{};
  if(claims.email!==OWNER_EMAIL||claims.email_verified!==true||claims.firebase?.sign_in_provider!=="google.com"){currentUser=null;status("Access denied: sign in with the verified PlotLab owner Google account.");return;}
  currentUser=user;startNotificationFeed();await refresh();
 }catch(error){currentUser=null;status("Could not verify owner session: "+(error.code||error.message));}
});
