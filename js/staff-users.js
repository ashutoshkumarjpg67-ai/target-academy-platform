import { createClient } from "../vendor/supabase-2.89.0.js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../config.js?v=16";
import { esc, firstErr, friendlyErr } from "./core.js?v=6";
import { skeletonHTML } from "./enhancements.js?v=5";

export function createStaffUsers(ctx) {
  const {
    sb, $app, getMe, getMyClasses, roleName, taCached,
    toast, toastWithNotify, taConfirm, showLoadError,
    guardForm, fv, clearFields, notifyUsers,
    enhanceFilePicker, prepareUploadFile, downloadCSV,
  } = ctx;

  /* ---------------- Users & enrollment (admin) ---------------- */
  async function renderUsers() {
    const me = getMe();
    const myClasses = getMyClasses();
    $app.innerHTML = skeletonHTML("list");
    const usersRes = await Promise.all([
      sb.from("profiles").select("id,full_name,role,phone,father_name,mother_name,dob,admission_date,address,photo_path,roll_number,session,created_at,is_active").order("created_at", { ascending: false }),
      sb.from("enrollments").select("user_id,class_id"),
    ]);
    if (firstErr(...usersRes)) { showLoadError("👥 Users", renderUsers); return; }
    const [{ data: users }, { data: enr }] = usersRes;
    const enrByUser = new Map();
    for (const e of (enr || [])) {
      let arr = enrByUser.get(e.user_id);
      if (!arr) { arr = []; enrByUser.set(e.user_id, arr); }
      arr.push(e.class_id);
    }
    const enrOf = (uid) => enrByUser.get(uid) || [];
    const classNameMap = new Map(myClasses.map(c => [c.id, c.name]));
    const className = (id) => classNameMap.get(id) || "?";
    const userById = new Map((users || []).map(u => [u.id, u]));
    // v101: duplicate/test account par sirf badge — delete/hide kabhi nahi
    const dupKey = (u) => String(u.full_name || "").trim().toLowerCase() + "|" + enrOf(u.id).slice().sort().join(",");
    const dupCounts = {};
    (users || []).forEach(u => { const k = dupKey(u); dupCounts[k] = (dupCounts[k] || 0) + 1; });
    const dupBadge = (u) => (dupCounts[dupKey(u)] > 1 || /test/i.test(u.full_name || ""))
      ? ` <span class="pill gold" title="Another account with the same name and class, or Test in the name — please check">⚠️ duplicate/test?</span>` : "";
    const urlMap = {};
    const photoPaths = (users || []).filter(u => u.photo_path).map(u => u.photo_path);
    if (photoPaths.length) {
      const { data: signed } = await taCached("avatar_urls:" + (() => { let h = 0; const j = photoPaths.join("|"); for (let i = 0; i < j.length; i++) h = ((h << 5) - h + j.charCodeAt(i)) | 0; return h; })(), 1800000, () => sb.storage.from("avatars").createSignedUrls(photoPaths, 3600));
      (signed || []).forEach(s => { if (s.path && s.signedUrl) urlMap[s.path] = s.signedUrl; });
    }

    $app.innerHTML = `
      <div class="card pol-sec"><h3>➕ Add a New Student Yourself</h3>
        <p>The student doesn't need to sign up — create the account yourself and give them the login details.</p>
        <label>Student's Name</label><input id="ns_name" placeholder="e.g. Rahul Kumar">
        <label>Email (student's or parent's)</label><input id="ns_email" type="email" placeholder="student@example.com">
        <label>Password (you decide — you will need to tell this to the student)</label><input id="ns_pass" type="text" placeholder="मज़बूत password रखें (कम से कम 6 अक्षर)">
        <label>Father's Name</label><input id="ns_father" placeholder="Father's name">
        <label>Mother's Name (optional)</label><input id="ns_mother" placeholder="Mother's name">
        <div class="row">
          <div><label>Date of Birth</label><input id="ns_dob" type="date"></div>
          <div><label>Admission Date</label><input id="ns_adm" type="date"></div>
        </div>
        <label>Mobile Number</label><input id="ns_phone" type="tel" placeholder="10-digit number">
        <label>Address</label><input id="ns_addr" placeholder="Village / locality, district">
        <label>Add to Class</label><select id="ns_class"><option value="">— Will add later —</option>${myClasses.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
        <div class="error" id="ns_err"></div>
        <div id="ns_done"></div>
        <button class="gold w-full" id="ns_add">Create Student</button>
        <button class="light w-full mt-sm" id="ns_cancel">Cancel</button>
      </div>
      <div class="card v45rows"><h3>👥 All Users (${(users || []).length})</h3>
      <p>Change roles and add students to classes from here.</p>
      <div class="v45-tools">
        <input type="search" id="uSearch" placeholder="🔍 नाम, फ़ोन या क्लास खोजें…">
        <select id="uRoleFilter"><option value="">सभी • All Roles</option><option value="student">छात्र • Student</option><option value="teacher">शिक्षक • Teacher</option><option value="parent">अभिभावक • Parent</option><option value="admin">एडमिन • Admin</option></select>
        <button class="light small" id="usersCsvBtn">⬇ CSV Download</button>
        <span class="muted txt-sm">दिख रहे: <b id="uCount">${(users || []).length}</b></span>
      </div>
      ${(users || []).map(u => `
        <div class="item" data-urow data-urole="${esc(u.role)}" data-usearch="${esc((u.full_name + " " + (u.phone || "") + " " + (u.roll_number || "") + " " + (u.session || "") + " " + enrOf(u.id).map(className).join(" ") + " " + roleName(u.role)).toLowerCase())}" style="align-items:flex-start">
          ${u.photo_path && urlMap[u.photo_path]
            ? `<img src="${urlMap[u.photo_path]}" alt="" class="zoomable" title="Tap to view larger" data-zoom="${urlMap[u.photo_path]}" style="width:44px; height:44px; border-radius:50%; object-fit:cover; flex:0 0 auto" loading="lazy" decoding="async">`
            : `<div class="avatar" style="width:44px; height:44px; font-size:17px">${esc(((u.full_name || "?").trim()[0] || "?").toUpperCase())}</div>`}
          <div style="flex:1; cursor:pointer" data-udetail="${u.id}" title="विवरण देखें">
            <div class="t">${esc(u.full_name)} ${u.id === me.id ? '<span class="pill gold">You</span>' : ""}${dupBadge(u)}</div>
            <div class="s">${esc(roleName(u.role))}${u.role === "student" ? " • " + (enrOf(u.id).map(className).join(", ") || "No class") : ""}
            ${u.roll_number ? `<br>Roll Number: ${esc(u.roll_number)}` : ""}${u.session ? ` • Session: ${esc(u.session)}` : ""}
            ${u.father_name ? `<br>Father: ${esc(u.father_name)}` : ""}${u.dob ? ` • Born: ${esc(u.dob)}` : ""}${u.admission_date ? `<br>Admission: ${esc(u.admission_date)}` : ""}${u.phone ? ` • 📞 ${esc(u.phone)}` : ""}</div>
            <div id="edit-${u.id}" class="hidden mt-sm"></div>
          </div>
          <div style="display:flex; flex-direction:column; gap:6px; align-items:flex-end">
            ${u.role === "student" ? enrOf(u.id).map(cid => `<button class="light small" data-unenroll="${u.id}:${cid}" title="Remove from class">${esc(className(cid))} ✕</button>`).join("") : ""}
            ${u.role === "student" ? `<select data-enroll="${u.id}" style="width:auto; padding:7px">
              <option value="">+ Class…</option>
              ${myClasses.filter(c => !enrOf(u.id).includes(c.id)).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}
            </select>` : ""}
            ${u.is_active === false ? `<span class="pill red">Suspended</span>` : ""}
            ${u.id !== me.id ? `<button class="light small" data-suspend="${u.id}" data-suspend-to="${u.is_active === false ? "1" : "0"}">${u.is_active === false ? "\u25b6 Resume" : "\u23f8 Suspend"}</button>` : ""}
            <button class="light small" data-edit="${u.id}">✏️ Edit</button>
            ${u.id !== me.id ? `<button class="danger small" data-deluser="${u.id}" data-delname="${esc(u.full_name)}">🗑 Delete</button>` : ""}
          </div>
        </div>`).join("")}
    </div>`;

    const mountEditForm = (uid) => {
      const box = document.getElementById("edit-" + uid);
      if (!box || box.dataset.mounted === "1") return;
      const u = userById.get(uid);
      if (!u) return;
      box.dataset.mounted = "1";
      box.innerHTML = `
        <label>Name</label><input id="e_name-${u.id}" value="${esc(u.full_name)}">
        <label>Father's Name</label><input id="e_father-${u.id}" value="${esc(u.father_name || "")}">
        <label>Mother's Name</label><input id="e_mother-${u.id}" value="${esc(u.mother_name || "")}">
        <div class="row">
          <div><label>Date of Birth</label><input id="e_dob-${u.id}" type="date" value="${esc(u.dob || "")}"></div>
          <div><label>Admission Date</label><input id="e_adm-${u.id}" type="date" value="${esc(u.admission_date || "")}"></div>
        </div>
        <label>Mobile</label><input id="e_phone-${u.id}" value="${esc(u.phone || "")}">
        <label>Address</label><input id="e_addr-${u.id}" value="${esc(u.address || "")}">
        <div class="row">
          <div><label>Roll Number</label><input id="e_roll-${u.id}" value="${esc(u.roll_number || "")}" placeholder="e.g. 12"></div>
          <div><label>Session</label><input id="e_session-${u.id}" value="${esc(u.session || "")}" placeholder="e.g. 2026-27"></div>
        </div>
        <label>Profile Photo</label><input id="e_photo-${u.id}" type="file" accept="image/*">
        <label>Role</label>
        <select data-role="${u.id}" ${u.id === me.id ? "disabled title=\"अपना role खुद नहीं बदल सकते\"" : ""}>
          ${["student","teacher","parent","admin"].map(r => `<option value="${r}" ${u.role === r ? "selected" : ""}>${r}</option>`).join("")}
        </select>
        <div class="row mt-sm"><button class="gold small" data-save="${u.id}">💾 Save</button><button class="light small" data-editcancel="${u.id}">Cancel</button></div>`;

      const sel = box.querySelector("[data-role]");
      if (sel) {
        sel.dataset.prev = sel.value;
        sel.onchange = async () => {
          const prev = sel.dataset.prev, next = sel.value;
          const revert = () => { sel.value = prev; };
          if (sel.dataset.role === me.id) { toast("अपना role खुद नहीं बदल सकते"); revert(); return; }
          const target = userById.get(sel.dataset.role);
          if (prev === "admin" && next !== "admin" && (users || []).filter(x => x.role === "admin").length <= 1) {
            toast("आख़िरी admin का role नहीं बदल सकते — पहले किसी और को admin बनाएँ", 4200); revert(); return;
          }
          if (!(await taConfirm(`${target ? target.full_name : "User"} का role "${prev}" से "${next}" करें?`))) { revert(); return; }
          const { data: upd, error } = await sb.from("profiles").update({ role: next }).eq("id", sel.dataset.role).select("id,role");
          if (error || !upd || !upd.length) { toast("Role नहीं बदला — " + (error ? friendlyErr(error) : "अनुमति जाँचें")); revert(); return; }
          sel.dataset.prev = next;
          toast("Role changed ✅"); renderUsers();
        };
      }
      const photoInp = document.getElementById("e_photo-" + uid);
      if (photoInp) enhanceFilePicker(photoInp, { imageOnly: true });
      const saveBtn = box.querySelector("[data-save]");
      if (saveBtn) {
        saveBtn.onclick = async () => {
          try {
            let photo_path;
            const file0 = document.getElementById("e_photo-" + uid).files[0];
            if (file0) {
              const file = await prepareUploadFile(file0);
              const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
              photo_path = `${uid}/${Date.now()}.${ext}`;
              const { error: ue } = await sb.storage.from("avatars").upload(photo_path, file, { upsert: true });
              if (ue) throw ue;
            }
            const upd = {
              full_name: document.getElementById("e_name-" + uid).value.trim(),
              father_name: document.getElementById("e_father-" + uid).value.trim() || null,
              mother_name: document.getElementById("e_mother-" + uid).value.trim() || null,
              dob: document.getElementById("e_dob-" + uid).value || null,
              admission_date: document.getElementById("e_adm-" + uid).value || null,
              phone: document.getElementById("e_phone-" + uid).value.trim() || null,
              address: document.getElementById("e_addr-" + uid).value.trim() || null,
              roll_number: document.getElementById("e_roll-" + uid).value.trim() || null,
              session: document.getElementById("e_session-" + uid).value.trim() || null,
            };
            if (photo_path) upd.photo_path = photo_path;
            const { data: savedU, error } = await sb.from("profiles").update(upd).eq("id", uid).select("id");
            if (error) throw error;
            if (!savedU || !savedU.length) throw new Error("सेव नहीं हुआ — कृपया अनुमति या नेटवर्क जाँचें");
            toast("Details saved ✅"); renderUsers();
          } catch (e) { toast("Error: " + e.message); }
        };
        guardForm(saveBtn, ["e_name-" + uid], () => fv("e_name-" + uid).length > 0);
      }
      const cancelBtn = box.querySelector("[data-editcancel]");
      if (cancelBtn) cancelBtn.onclick = () => box.classList.add("hidden");
    };

    $app.querySelectorAll("[data-unenroll]").forEach(b => b.onclick = async () => {
      const [uid, cid] = b.dataset.unenroll.split(":");
      if (!(await taConfirm(`Remove this student from ${className(+cid)}? Their old results, fees and attendance will stay saved.`))) return;
      const { data: del, error } = await sb.from("enrollments").delete().eq("user_id", uid).eq("class_id", +cid).select("user_id");
      if (error) return toast("Error: " + friendlyErr(error));
      if (!del || !del.length) return toast("हटाया नहीं गया — अनुमति जाँचें");
      toast("Removed from class ✅"); renderUsers();
    });
    $app.querySelectorAll("[data-enroll]").forEach(sel => sel.onchange = async () => {
      if (!sel.value) return;
      const { error } = await sb.from("enrollments").insert({ user_id: sel.dataset.enroll, class_id: +sel.value });
      if (error) return toast("Error: " + error.message);
      const { data: cls } = await sb.from("classes").select("name").eq("id", +sel.value).single();
      const nres = await notifyUsers([sel.dataset.enroll], "admission", "✅ Admission Done",
        `You have got admission in ${cls?.name || "your class"}. Now you will find Notes, Tests and Homework in this app itself. 🎓`);
      toastWithNotify("Student added to the class 🎓", nres); renderUsers();
    });
    $app.querySelectorAll("[data-deluser]").forEach(b => b.onclick = async () => {
      const targetU = userById.get(b.dataset.deluser);
      if (targetU && targetU.role === "admin" && (users || []).filter(u => u.role === "admin").length <= 1)
        return toast("आख़िरी admin को delete नहीं कर सकते — पहले किसी और को admin बनाएँ", 4500);
      const name = b.dataset.delname;
      if (!(await taConfirm(`Delete "${name}"? Their fees, results, attendance, submissions — all data will be deleted and they will no longer be able to log in.`))) return;
      if (!(await taConfirm("Are you sure? This cannot be undone."))) return;
      const { data: gone, error } = await sb.rpc("ta_delete_account", { p_user_id: b.dataset.deluser });
      if (error) return toast("Error: " + error.message);
      if (gone !== true) return toast("❌ Not deleted — please tell me");
      toast("User deleted 🗑"); renderUsers();
    });
    $app.querySelectorAll("[data-suspend]").forEach(b => b.onclick = async () => {
      const toActive = b.dataset.suspendTo === "1";
      if (b.dataset.suspend === me.id) return toast("अपना खाता खुद suspend नहीं कर सकते");
      const targetU = userById.get(b.dataset.suspend);
      if (!toActive && targetU && targetU.role === "admin" && (users || []).filter(u => u.role === "admin" && u.is_active !== false).length <= 1)
        return toast("आख़िरी सक्रिय admin को suspend नहीं कर सकते — पहले किसी और को admin बनाएँ", 4500);
      if (!toActive && !(await taConfirm("इस खाते को suspend करें? User login के बाद app नहीं खोल पाएगा, जब तक Resume न करें।"))) return;
      const { data: upd, error } = await sb.from("profiles").update({ is_active: toActive }).eq("id", b.dataset.suspend).select("id");
      if (error) return toast("Error: " + friendlyErr(error));
      if (!upd || !upd.length) return toast("बदलाव नहीं हुआ — अनुमति जाँचें");
      toast(toActive ? "Account resumed \u2705" : "Account suspended \u23f8"); renderUsers();
    });
    $app.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => {
      const uid = b.dataset.edit;
      mountEditForm(uid);
      const box = document.getElementById("edit-" + uid);
      if (box) box.classList.toggle("hidden");
    });
    document.getElementById("ns_add").onclick = async () => {
      const err = document.getElementById("ns_err");
      const done = document.getElementById("ns_done");
      err.textContent = ""; done.innerHTML = "";
      const name = document.getElementById("ns_name").value.trim();
      const email = document.getElementById("ns_email").value.trim();
      const pass = document.getElementById("ns_pass").value;
      const classId = document.getElementById("ns_class").value;
      if (!name || !email || !pass) { err.textContent = "कृपया नाम, ईमेल और पासवर्ड — तीनों भरें"; return; }
      if (pass.length < 6) { err.textContent = "पासवर्ड कम से कम 6 अक्षरों का रखें"; return; }
      const btn = document.getElementById("ns_add");
      btn.disabled = true; btn.textContent = "Creating…";
      try {
        // Separate throwaway client so the admin's own login session is untouched.
        const sbNew = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, storageKey: "sb-student-create" } });
        const { data, error } = await sbNew.auth.signUp({ email, password: pass, options: { data: { full_name: name } } });
        await sbNew.auth.signOut();
        if (error) throw error;
        const newId = data?.user?.id;
        if (!newId) throw new Error("Account not created — this email may already exist");
        // v99: maujooda email par Supabase obfuscated user deta hai jiske
        // identities khaali hote hain — aage badhe to purane user ka data
        // overwrite ho jata. Yahi rok do.
        if (!data.user.identities || !data.user.identities.length) {
          throw new Error("ये email पहले से registered है — नया account नहीं बना, पुराना data सुरक्षित है। छात्र को वही email से login करने को कहें या दूसरा email दें।");
        }
        let partial = "";
        if (classId) {
          const { error: e2 } = await sb.from("enrollments").insert({ user_id: newId, class_id: +classId });
          if (e2) partial = "class में जोड़ना बाकी है (" + friendlyErr(e2) + ") — Users list से जोड़ दें";
        }
        const details = {
          father_name: document.getElementById("ns_father").value.trim() || null,
          mother_name: document.getElementById("ns_mother").value.trim() || null,
          dob: document.getElementById("ns_dob").value || null,
          admission_date: document.getElementById("ns_adm").value || new Date().toISOString().slice(0, 10),
          phone: document.getElementById("ns_phone").value.trim() || null,
          address: document.getElementById("ns_addr").value.trim() || null,
        };
        const { data: savedP, error: e3 } = await sb.from("profiles").update(details).eq("id", newId).select("id");
        if (e3) partial = (partial ? partial + "; " : "") + "details save नहीं हुए (" + friendlyErr(e3) + ") — Users list में Edit से भर दें";
        else if (!savedP || !savedP.length) partial = (partial ? partial + "; " : "") + "profile row नहीं मिला — विवरण सेव नहीं हो पाए, कृपया एडमिन को सूचित करें";
        const { data: clsN } = classId ? await sb.from("classes").select("name").eq("id", +classId).single() : { data: null };
        const nres = await notifyUsers([newId], "welcome", "🎉 Welcome to Target Academy!",
          `Your account has been created${clsN?.name ? ` and you have got admission in ${clsN.name}` : ""}. Here you will find Notes, Tests, Homework and Fees — everything in one place. Best wishes for your studies! 📚`);
        // v99: password card tab tak rahe jab tak admin khud band na kare —
        // pehle 4 second me gayab ho jata tha aur password kho jata tha.
        done.innerHTML = `<div class="card card-ok" style="margin:10px 0">
          <b>✅ Student created!</b><br>Give these details to the student —<br>
          📧 Email: <b>${esc(email)}</b><br>🔑 Password: <b>${esc(pass)}</b><br>
          🔗 Link: ashutoshkumarjpg67-ai.github.io/target-academy-platform
          ${partial ? `<br><span class="txt-bad-b">⚠️ Account बन गया, पर: ${esc(partial)}</span>` : ""}
          <div class="row mt-10"><button type="button" class="light small" id="ns_copy">📋 Copy Details</button><button type="button" class="gold small" id="ns_done_btn">Done — Show List</button></div></div>`;
        document.getElementById("ns_copy").onclick = async () => {
          const txt = `Target Academy login\nEmail: ${email}\nPassword: ${pass}\nLink: https://ashutoshkumarjpg67-ai.github.io/target-academy-platform/`;
          try { await navigator.clipboard.writeText(txt); toast("📋 Details copy हो गई"); }
          catch (_) { toast("Copy नहीं हुआ — ऊपर से लिख लें", 4000); }
        };
        document.getElementById("ns_done_btn").onclick = () => renderUsers();
        toastWithNotify(partial ? "Student बना, कुछ काम बाकी है ⚠️" : "Student created 🎓", nres);
        btn.disabled = false; btn.textContent = "Create Student";
      } catch (e) {
        err.textContent = e.message;
        btn.disabled = false; btn.textContent = "Create Student";
      }
    };
    // v101: student detail modal (loaded data + fees/attendance summary)
    $app.querySelectorAll("[data-udetail]").forEach(el => el.onclick = async (ev) => {
      if (ev.target.closest("input,select,textarea,button,label")) return;
      const u = userById.get(el.dataset.udetail); if (!u) return;
      const ov = document.createElement("div");
      ov.className = "pal-overlay";
      const row = (k, v) => v ? `<div class="drow"><span class="dl">${k}</span><span class="dv">${esc(v)}</span></div>` : "";
      ov.innerHTML = `<div class="pal-sheet" role="dialog" aria-modal="true" style="max-height:86vh; overflow:auto">
        <div class="pal-head"><b>👤 ${esc(u.full_name)}${dupBadge(u)}</b></div>
        ${row("Role", roleName(u.role))}
        ${row("Class", enrOf(u.id).map(className).join(", "))}
        ${row("Phone", u.phone)}
        ${row("Father", u.father_name)}
        ${row("Mother", u.mother_name)}
        ${row("Roll Number", u.roll_number)}
        ${row("Session", u.session)}
        ${row("Date of Birth", u.dob)}
        ${row("Admission", u.admission_date)}
        ${row("Address", u.address)}
        ${row("Status", u.is_active === false ? "Suspended" : "Active")}
        <div class="drow"><span class="dl">फ़ीस बकाया</span><span class="dv" id="udFee">⏳</span></div>
        <div class="drow"><span class="dl">उपस्थिति</span><span class="dv" id="udAtt">⏳</span></div>
        <button class="light w-full mt-md" data-udclose>Close</button>
      </div>`;
      document.body.appendChild(ov);
      ov.querySelector("[data-udclose]").onclick = () => ov.remove();
      ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
      try {
        const [feeRes, attRes] = await Promise.all([
          sb.from("fee_records").select("amount,paid_amount").eq("student_id", u.id).is("deleted_at", null),
          sb.from("attendance").select("status").eq("student_id", u.id),
        ]);
        const feeEl = ov.querySelector("#udFee"), attEl = ov.querySelector("#udAtt");
        if (feeEl) feeEl.textContent = feeRes.error ? "—" : "₹" + (feeRes.data || []).reduce((sm, r) => sm + Math.max(0, +r.amount - +r.paid_amount), 0).toLocaleString("en-IN");
        if (attEl) {
          const rows = attRes.data || [];
          attEl.textContent = attRes.error || !rows.length ? "—" : Math.round(rows.filter(r => r.status === "present").length / rows.length * 100) + "% (" + rows.filter(r => r.status === "present").length + "/" + rows.length + ")";
        }
      } catch (_) {}
    });
    guardForm("ns_add", ["ns_name", "ns_email", "ns_pass"], () =>
      fv("ns_name").length > 0 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fv("ns_email")) && fv("ns_pass").length >= 6);
    document.getElementById("ns_cancel").onclick = () => {
      clearFields(["ns_name", "ns_email", "ns_pass", "ns_father", "ns_mother", "ns_dob", "ns_adm", "ns_phone", "ns_addr", "ns_class"]);
      document.getElementById("ns_err").textContent = "";
    };
    const applyUFilter = () => {
      const q = (document.getElementById("uSearch")?.value || "").trim().toLowerCase();
      const rf = document.getElementById("uRoleFilter")?.value || "";
      let shown = 0;
      $app.querySelectorAll("[data-urow]").forEach(row => {
        const ok = (!rf || row.dataset.urole === rf) && (!q || (row.dataset.usearch || "").includes(q));
        row.style.display = ok ? "" : "none";
        if (ok) shown++;
      });
      const cnt = document.getElementById("uCount");
      if (cnt) cnt.textContent = shown;
    };
    document.getElementById("uSearch").oninput = applyUFilter;
    document.getElementById("uRoleFilter").onchange = applyUFilter;
    document.getElementById("usersCsvBtn").onclick = () => {
      const studs = (users || []).filter(u => u.role === "student");
      if (!studs.length) return toast("No students to download");
      // Email column dropped: profiles holds no email (it lives in Auth), so it was always blank.
      downloadCSV("students.csv", ["Name", "Class", "Phone", "Father Name", "Date of Birth", "Admission Date", "Address"],
        studs.map(u => [u.full_name, enrOf(u.id).map(className).join(", "), u.phone || "", u.father_name || "", u.dob || "", u.admission_date || "", u.address || ""]));
      toast("CSV downloaded ⬇");
    };
  }

  return { renderUsers };
}
