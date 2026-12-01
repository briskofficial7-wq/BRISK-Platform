// لوحة التحكم الإدارية لنظام BRISK 1.0 — مربوطة مباشرة بـ PostgreSQL (Supabase)
let DB = {
  profiles: [],
  courses: [],
  projects: [],
  certificates: [],
  announcements: [],
  complaints: [],
  finance: []
};
let showArchivedCerts = false;
let charts = {};

function toggleSidebar(open) {
  document.getElementById("sidebar").classList.toggle("open", open);
  document.getElementById("sidebarBackdrop").classList.toggle("open", open);
}

function showSection(secId, btn) {
  document.querySelectorAll(".section-view").forEach(s => s.classList.remove("active"));
  document.getElementById(secId).classList.add("active");
  document.querySelectorAll(".nav-item").forEach(b => b.classList.remove("active"));
  if (btn) {
    btn.classList.add("active");
    document.getElementById("pageTitle").textContent = btn.textContent.trim();
  }
  toggleSidebar(false);
}

function openModal(id) {
  document.getElementById(id).classList.add("open");
}

function closeModal(id) {
  document.getElementById(id).classList.remove("open");
}

async function uploadToStorage(file, folder) {
  if (!file) return null;
  const cleanName = `${folder}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, "")}`;
  const { error } = await window.sb.storage.from("brisk-files").upload(cleanName, file, { upsert: true });
  if (error) {
    alert("تعذر رفع الملف: " + error.message);
    return null;
  }
  const { data } = window.sb.storage.from("brisk-files").getPublicUrl(cleanName);
  return data.publicUrl;
}

async function initAdmin() {
  const statusEl = document.getElementById("adminUserLabel");
  const certDateInput = document.getElementById("cDate");
  if (certDateInput) {
    certDateInput.value = new Date().toISOString().split("T")[0];
  }

  try {
    if (!window.sb || !window.sb.auth) {
      throw new Error("تعذر تهيئة اتصال قاعدة البيانات (Supabase).");
    }

    const { data: sessionData, error: sessionError } = await window.sb.auth.getSession();
    if (sessionError) {
      throw new Error("خطأ في الجلسة: " + sessionError.message);
    }

    const session = sessionData?.session;
    if (!session) {
      window.location.href = "./login.html";
      return;
    }

    const { data: me, error: profileError } = await window.sb
      .from("profiles")
      .select("id, full_name, email, role, status")
      .eq("id", session.user.id)
      .single();

    if (profileError || !me) {
      throw new Error("تعذر قراءة بيانات الحساب من جدول profiles.");
    }

    const roleClean = String(me.role || "").trim().toLowerCase();
    const statusClean = String(me.status || "").trim().toLowerCase();
    const isAuthorized = statusClean === "active" && (roleClean === "admin" || roleClean === "staff");

    if (!isAuthorized) {
      alert("عذراً، هذه الصفحة مخصصة لإدارة شركة بريسك فقط.");
      window.location.href = "./dashboard.html";
      return;
    }

    const roleLabel = roleClean === "admin" ? "مدير النظام" : "موظف";
    if (statusEl) {
      statusEl.textContent = `مرحباً، ${me.full_name || me.email} (${roleLabel})`;
    }

    await refreshAllData();
  } catch (err) {
    console.error("Admin init error:", err);
    if (statusEl) {
      statusEl.textContent = "خطأ: " + (err.message || "تعذر التحقق");
    }
    alert(err.message || "حدث خطأ أثناء تحميل لوحة التحكم.");
  }
}

async function refreshAllData() {
  const results = await Promise.allSettled([
    window.sb.from("profiles").select("*").order("created_at", { ascending: false }),
    window.sb.from("courses").select("*").order("created_at", { ascending: false }),
    window.sb.from("projects").select("*").order("created_at", { ascending: false }),
    window.sb.from("certificates").select("*").order("issued_at", { ascending: false }),
    window.sb.from("announcements").select("*").order("created_at", { ascending: false }),
    window.sb.from("complaints").select("*").order("created_at", { ascending: false }),
    window.sb.from("financial_transactions").select("*").order("created_at", { ascending: false }),
  ]);

  const getData = (idx) =>
    results[idx]?.status === "fulfilled" && !results[idx].value?.error
      ? (results[idx].value.data || [])
      : [];

  DB.profiles = getData(0);
  DB.courses = getData(1);
  DB.projects = getData(2);
  DB.certificates = getData(3);
  DB.announcements = getData(4);
  DB.complaints = getData(5);
  DB.finance = getData(6);

  renderOverview();
  renderUsersTable();
  renderStaffTable();
  renderFinance();
  renderCerts();
  renderCourses();
  renderProjects();
  renderAnnouncements();
  renderComplaints();
}

function renderOverview() {
  const total = DB.profiles.length;
  const active = DB.profiles.filter(u => u.status === "active").length;
  const disabled = total - active;
  const actCourses = DB.courses.filter(c => c.status === "active").length;
  const compCourses = DB.courses.filter(c => c.status === "completed").length;

  document.getElementById("kpiTotalUsers").textContent = total;
  document.getElementById("kpiActiveUsers").textContent = active;
  document.getElementById("kpiDisabledUsers").textContent = disabled;
  document.getElementById("kpiActiveCourses").textContent = actCourses;
  document.getElementById("kpiCompletedCourses").textContent = compCourses;
  document.getElementById("kpiTotalProjects").textContent = DB.projects.length;

  const countBy = (arr, key) => arr.reduce((acc, x) => {
    const k = x[key] || "غير محدد";
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});

  const makeChart = (id, type, labels, data, colors) => {
    if (charts[id]) charts[id].destroy();
    const ctx = document.getElementById(id);
    if (!ctx) return;
    charts[id] = new Chart(ctx, {
      type,
      data: {
        labels,
        datasets: [{
          label: "العدد",
          data,
          backgroundColor: colors,
          borderColor: "#4c2481",
          tension: 0.35
        }]
      },
      options: {
        responsive: true,
        plugins: { legend: { display: type !== "bar" && type !== "line" } }
      }
    });
  };

  const byDate = {};
  DB.profiles.forEach(u => {
    const d = (u.created_at || "").slice(0, 10);
    if (d) byDate[d] = (byDate[d] || 0) + 1;
  });
  const dates = Object.keys(byDate).sort().slice(-10);
  makeChart("chartRegistrations", "line", dates, dates.map(d => byDate[d]), "rgba(76,36,129,0.2)");

  const unis = countBy(DB.profiles, "university");
  makeChart("chartUniversities", "bar", Object.keys(unis), Object.values(unis), "#4c2481");

  const facs = countBy(DB.profiles, "faculty");
  makeChart("chartFaculties", "doughnut", Object.keys(facs), Object.values(facs), ["#4c2481", "#e6b036", "#6b3ba8", "#059669", "#dc2626", "#64748b"]);

  const certTypesMap = { course: "إتمام كورس", project: "إنشاء مشروع", experience: "خبرة", volunteer: "تطوع" };
  const cCounts = {};
  DB.certificates.forEach(c => {
    const k = certTypesMap[c.cert_type] || "أخرى";
    cCounts[k] = (cCounts[k] || 0) + 1;
  });
  makeChart("chartCerts", "pie", Object.keys(cCounts), Object.values(cCounts), ["#4c2481", "#e6b036", "#059669", "#3b82f6"]);
}

function renderUsersTable() {
  const q = (document.getElementById("userSearch").value || "").trim().toLowerCase();
  const list = DB.profiles.filter(u =>
    (u.full_name || "").toLowerCase().includes(q) ||
    (u.email || "").toLowerCase().includes(q) ||
    (u.university || "").toLowerCase().includes(q)
  );
  document.getElementById("uTotal").textContent = DB.profiles.length;
  document.getElementById("uActive").textContent = DB.profiles.filter(u => u.status === "active").length;
  document.getElementById("uDisabled").textContent = DB.profiles.filter(u => u.status !== "active").length;

  document.getElementById("studentsDatalist").innerHTML = DB.profiles.map(u => `<option value="${u.full_name}"></option>`).join("");

  document.getElementById("usersTbody").innerHTML = list.map(u => `
    <tr>
      <td><strong>${u.full_name}</strong></td>
      <td dir="ltr">${u.email}</td>
      <td dir="ltr">${u.whatsapp || "—"}</td>
      <td>${u.university || "—"}</td>
      <td>${u.major || "—"}</td>
      <td>
        <select class="form-control" style="padding:4px 8px;font-size:12.5px;" onchange="updateUserRole('${u.id}', this.value)">
          <option value="student" ${u.role === "student" ? "selected" : ""}>طالب</option>
          <option value="trainer" ${u.role === "trainer" ? "selected" : ""}>مدرب</option>
          <option value="staff" ${u.role === "staff" ? "selected" : ""}>موظف</option>
          <option value="admin" ${u.role === "admin" ? "selected" : ""}>مدير</option>
        </select>
      </td>
      <td><span class="badge ${u.status === "active" ? "b-green" : "b-red"}">${u.status === "active" ? "نشط" : "معطل"}</span></td>
      <td>
        <button class="btn btn-sm ${u.status === "active" ? "btn-red" : "btn-green"}" onclick="toggleUserStatus('${u.id}','${u.status}')">
          ${u.status === "active" ? "تعطيل" : "تفعيل"}
        </button>
        <button class="btn btn-outline btn-sm" onclick="viewUser('${u.id}')">👁️</button>
      </td>
    </tr>
  `).join("") || '<tr><td colspan="8" style="text-align:center;">لا توجد حسابات مطابقة</td></tr>';
}

async function updateUserRole(id, role) {
  const { error } = await window.sb.from("profiles").update({ role }).eq("id", id);
  if (error) { alert("تعذر تحديث المنصب: " + error.message); return; }
  await refreshAllData();
}

async function toggleUserStatus(id, cur) {
  const next = cur === "active" ? "disabled" : "active";
  const { error } = await window.sb.from("profiles").update({ status: next }).eq("id", id);
  if (error) { alert("تعذر تحديث حالة الحساب: " + error.message); return; }
  await refreshAllData();
}

function viewUser(id) {
  const u = DB.profiles.find(x => x.id === id);
  if (!u) return;
  document.getElementById("detailTitle").textContent = "بيانات المستخدم: " + u.full_name;
  document.getElementById("detailBody").innerHTML = `
    <p><strong>البريد:</strong> <span dir="ltr">${u.email}</span></p>
    <p><strong>الواتساب:</strong> <span dir="ltr">${u.whatsapp || "—"}</span></p>
    <p><strong>الجامعة:</strong> ${u.university || "—"}</p>
    <p><strong>الكلية / التخصص:</strong> ${u.faculty || "—"} — ${u.major || "—"}</p>
    <p><strong>المستوى الدراسي:</strong> ${u.academic_level || "—"}</p>
    <p><strong>السكن:</strong> ${u.residential_area || "—"}</p>
    <p><strong>تاريخ الميلاد:</strong> ${u.birth_date || "—"}</p>
  `;
  openModal("detailModal");
}

function renderStaffTable() {
  const staff = DB.profiles.filter(u => ["admin", "staff", "trainer"].includes(u.role));
  document.getElementById("sStaffCount").textContent = staff.filter(u => u.role === "staff").length;
  document.getElementById("sAdminCount").textContent = staff.filter(u => u.role === "admin").length;
  document.getElementById("sTrainerCount").textContent = staff.filter(u => u.role === "trainer").length;

  const roleAr = { admin: "مدير", staff: "موظف", trainer: "مدرب" };
  document.getElementById("staffTbody").innerHTML = staff.map(s => `
    <tr>
      <td><strong>${s.full_name}</strong></td>
      <td dir="ltr">${s.email}</td>
      <td dir="ltr">${s.whatsapp || "—"}</td>
      <td><span class="badge b-purple">${roleAr[s.role]}</span></td>
      <td><span class="badge ${s.status === "active" ? "b-green" : "b-red"}">${s.status === "active" ? "فعال" : "معطل"}</span></td>
      <td><strong>${Number(s.revenue_brought || 0).toFixed(2)}</strong></td>
      <td>
        <button class="btn btn-gold btn-sm" onclick="editStaffRevenue('${s.id}', ${Number(s.revenue_brought || 0)})">تعديل العهدة</button>
        <button class="btn btn-outline btn-sm" onclick="viewUser('${s.id}')">👁️</button>
      </td>
    </tr>
  `).join("") || '<tr><td colspan="7" style="text-align:center;">لا يوجد موظفون بعد (رقِّ أي مستخدم من قسم المستخدمين)</td></tr>';

  document.getElementById("finStaff").innerHTML = '<option value="">— بدون —</option>' +
    staff.map(s => `<option value="${s.id}">${s.full_name}</option>`).join("");
}

async function editStaffRevenue(id, cur) {
  const val = prompt("أدخل إجمالي الإيرادات / العهدة التي أدخلها الموظف للشركة:", cur);
  if (val === null || isNaN(Number(val))) return;
  const { error } = await window.sb.from("profiles").update({ revenue_brought: Number(val) }).eq("id", id);
  if (error) { alert("تعذر تحديث العهدة: " + error.message); return; }
  await refreshAllData();
}

function renderFinance() {
  const inc = DB.finance.filter(x => x.tx_type === "income").reduce((a, b) => a + Number(b.amount), 0);
  const exp = DB.finance.filter(x => x.tx_type === "expense").reduce((a, b) => a + Number(b.amount), 0);
  const pay = DB.finance.filter(x => x.tx_type === "staff_payout").reduce((a, b) => a + Number(b.amount), 0);

  document.getElementById("fBalance").textContent = (inc - exp - pay).toFixed(2);
  document.getElementById("fExpense").textContent = exp.toFixed(2);
  document.getElementById("fPayout").textContent = pay.toFixed(2);

  document.getElementById("finCourse").innerHTML = '<option value="">— بدون —</option>' +
    DB.courses.map(c => `<option value="${c.id}">${c.title}</option>`).join("");

  const typeAr = { income: "إيراد", expense: "مصروف تشغيلي", staff_payout: "صرف لموظف" };
  const typeCls = { income: "b-green", expense: "b-red", staff_payout: "b-gold" };
  document.getElementById("financeTbody").innerHTML = DB.finance.map(f => `
    <tr>
      <td>${(f.created_at || "").slice(0, 10)}</td>
      <td><span class="badge ${typeCls[f.tx_type]}">${typeAr[f.tx_type]}</span></td>
      <td><strong>${Number(f.amount).toFixed(2)}</strong></td>
      <td>${f.details || "—"}</td>
    </tr>
  `).join("") || '<tr><td colspan="4" style="text-align:center;">لا توجد معاملات مالية مسجلة بعد</td></tr>';
}

document.getElementById("financeForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const { error } = await window.sb.from("financial_transactions").insert({
    tx_type: document.getElementById("finType").value,
    amount: Number(document.getElementById("finAmount").value),
    course_id: document.getElementById("finCourse").value || null,
    staff_id: document.getElementById("finStaff").value || null,
    details: document.getElementById("finDetails").value.trim()
  });
  if (error) { alert("تعذر حفظ المعاملة المالية: " + error.message); return; }
  e.target.reset();
  await refreshAllData();
});

function toggleCertArchive() {
  showArchivedCerts = !showArchivedCerts;
  document.getElementById("certTrashBtn").textContent = showArchivedCerts ? "📋 عرض الشهادات الفعالة" : "🗑️ عرض الأرشيف (المعطلة)";
  renderCerts();
}

function renderCerts() {
  const active = DB.certificates.filter(c => c.status === "active");
  const revoked = DB.certificates.filter(c => c.status !== "active");
  document.getElementById("cActiveCount").textContent = active.length;
  document.getElementById("cRevokedCount").textContent = revoked.length;

  const list = showArchivedCerts ? revoked : active;
  const typeAr = { course: "إتمام كورس", project: "إنشاء مشروع", experience: "خبرة", volunteer: "تطوع" };

  document.getElementById("certsTbody").innerHTML = list.map(c => `
    <tr>
      <td dir="ltr"><strong>${c.serial_id}</strong></td>
      <td>${c.student_name}</td>
      <td><span class="badge b-purple">${typeAr[c.cert_type] || c.cert_type}</span></td>
      <td>${c.related_title}</td>
      <td>${c.hours || "—"}</td>
      <td><span class="badge ${c.status === "active" ? "b-green" : "b-red"}">${c.status === "active" ? "مفعلة" : "ملغاة"}</span></td>
      <td>
        <button class="btn btn-gold btn-sm" onclick="previewCert('${c.id}')">👁️ عرض / QR</button>
        <button class="btn btn-sm ${c.status === "active" ? "btn-red" : "btn-green"}" onclick="toggleCertStatus('${c.id}','${c.status}')">
          ${c.status === "active" ? "تعطيل" : "إعادة تفعيل"}
        </button>
      </td>
    </tr>
  `).join("") || '<tr><td colspan="7" style="text-align:center;">لا توجد شهادات في هذه القائمة</td></tr>';
}

document.getElementById("certForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("certSubmitBtn");
  btn.disabled = true; btn.textContent = "جاري الإصدار...";

  const yr = new Date().getFullYear();
  const nextSeq = String(DB.certificates.length + 1).padStart(5, "0");
  const serialId = document.getElementById("cSerial").value.trim() || `Brisk-${yr}_${nextSeq}`;
  const file = document.getElementById("cFile").files[0];
  const fileUrl = file ? await uploadToStorage(file, "certificates") : null;

  const { error } = await window.sb.from("certificates").insert({
    serial_id: serialId,
    student_name: document.getElementById("cStudentName").value.trim(),
    student_phone: document.getElementById("cStudentPhone").value.trim(),
    cert_type: document.getElementById("cType").value,
    related_title: document.getElementById("cRelated").value.trim(),
    hours: Number(document.getElementById("cHours").value) || null,
    issuer_name: document.getElementById("cIssuer").value.trim(),
    custom_note: document.getElementById("cNote").value.trim(),
    issued_at: document.getElementById("cDate").value,
    file_url: fileUrl,
    status: "active"
  });

  btn.disabled = false; btn.textContent = "✅ إصدار وحفظ الشهادة";
  if (error) return alert("تعذر إصدار الشهادة: " + error.message);

  e.target.reset();
  closeModal("certModal");
  await refreshAllData();
});

async function toggleCertStatus(id, cur) {
  const { error } = await window.sb.from("certificates").update({ status: cur === "active" ? "revoked" : "active" }).eq("id", id);
  if (error) { alert("تعذر تحديث حالة الشهادة: " + error.message); return; }
  await refreshAllData();
}

function previewCert(id) {
  const c = DB.certificates.find(x => x.id === id);
  if (!c) return;
  const typeTitle = { course: "شهادة إتمام دورة تدريبية", project: "شهادة إنجاز مشروع", experience: "شهادة خبرة", volunteer: "شهادة عمل تطوعي" };
  document.getElementById("cpTypeTitle").textContent = typeTitle[c.cert_type] || "شهادة معتمدة";
  document.getElementById("cpName").textContent = c.student_name;
  document.getElementById("cpDesc").innerHTML = `قد أتمّ بنجاح متطلبات <strong style="color:var(--purple);">${c.related_title}</strong> ${c.hours ? `بواقع <strong>${c.hours}</strong> ساعة تدريبية` : ""}. ${c.custom_note || ""}`;
  document.getElementById("cpSerial").textContent = c.serial_id;
  document.getElementById("cpDate").textContent = c.issued_at;
  document.getElementById("cpIssuer").textContent = c.issuer_name || "إدارة شركة بريسك";

  const qrBox = document.getElementById("cpQrBox");
  qrBox.innerHTML = "";
  const verifyUrl = `${window.location.origin}/BRISK-Platform/verify-cert.html?code=${encodeURIComponent(c.serial_id)}`;
  new QRCode(qrBox, { text: verifyUrl, width: 92, height: 92, colorDark: "#4c2481", colorLight: "#ffffff" });

  const link = document.getElementById("cpFileLink");
  if (c.file_url) { link.href = c.file_url; link.style.display = "inline-flex"; }
  else { link.style.display = "none"; }

  openModal("certPreviewModal");
}

function renderCourses() {
  document.getElementById("coActive").textContent = DB.courses.filter(c => c.status === "active").length;
  document.getElementById("coCompleted").textContent = DB.courses.filter(c => c.status === "completed").length;
  document.getElementById("coursesTbody").innerHTML = DB.courses.map(c => `
    <tr>
      <td><strong>${c.title}</strong></td>
      <td>${c.hours}</td>
      <td>${c.price || 0}</td>
      <td>${c.trainer_name || "—"}</td>
      <td>${c.max_seats || "—"}</td>
      <td><span class="badge ${c.status === "active" ? "b-green" : "b-gold"}">${c.status === "active" ? "فعال" : c.status === "completed" ? "منتهي" : "مؤرشف"}</span></td>
      <td>
        <button class="btn btn-outline btn-sm" onclick="cycleCourseStatus('${c.id}','${c.status}')">تبديل الحالة</button>
      </td>
    </tr>
  `).join("") || '<tr><td colspan="7" style="text-align:center;">لا توجد كورسات بعد</td></tr>';
}

document.getElementById("courseForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const imgFile = document.getElementById("coImg").files[0];
  const imgUrl = imgFile ? await uploadToStorage(imgFile, "courses") : null;
  const { error } = await window.sb.from("courses").insert({
    title: document.getElementById("coTitle").value.trim(),
    hours: Number(document.getElementById("coHours").value),
    trainer_name: document.getElementById("coTrainer").value.trim(),
    price: Number(document.getElementById("coPrice").value) || 0,
    target_audience: document.getElementById("coTarget").value.trim(),
    max_seats: Number(document.getElementById("coSeats").value) || null,
    reg_start: document.getElementById("coRegStart").value || null,
    reg_end: document.getElementById("coRegEnd").value || null,
    course_start: document.getElementById("coStart").value || null,
    course_end: document.getElementById("coEnd").value || null,
    cert_authority: document.getElementById("coCertAuth").value.trim(),
    description: document.getElementById("coDesc").value.trim(),
    topics: document.getElementById("coTopics").value.trim(),
    images: imgUrl ? [imgUrl] : [],
    status: "active"
  });
  if (error) { alert("تعذر حفظ الكورس: " + error.message); return; }
  e.target.reset();
  closeModal("courseModal");
  await refreshAllData();
});

async function cycleCourseStatus(id, cur) {
  const next = cur === "active" ? "completed" : "active";
  const { error } = await window.sb.from("courses").update({ status: next }).eq("id", id);
  if (error) { alert("تعذر تحديث حالة الكورس: " + error.message); return; }
  await refreshAllData();
}

function renderProjects() {
  document.getElementById("prPublished").textContent = DB.projects.filter(p => p.status === "published").length;
  document.getElementById("prCancelled").textContent = DB.projects.filter(p => p.status !== "published").length;
  document.getElementById("projectsTbody").innerHTML = DB.projects.map(p => `
    <tr>
      <td><strong>${p.title}</strong></td>
      <td>${p.target_audience || "—"}</td>
      <td>${p.sponsor || "—"}</td>
      <td>${p.start_date || "—"}</td>
      <td>${p.max_seats || "—"}</td>
      <td><span class="badge ${p.status === "published" ? "b-green" : "b-red"}">${p.status === "published" ? "معلن" : "ملغى"}</span></td>
      <td><button class="btn btn-outline btn-sm" onclick="toggleProject('${p.id}','${p.status}')">${p.status === "published" ? "إلغاء" : "تفعيل"}</button></td>
    </tr>
  `).join("") || '<tr><td colspan="7" style="text-align:center;">لا توجد مشاريع بعد</td></tr>';
}

document.getElementById("projectForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const { error } = await window.sb.from("projects").insert({
    title: document.getElementById("prTitle").value.trim(),
    target_audience: document.getElementById("prTarget").value.trim(),
    sponsor: document.getElementById("prSponsor").value.trim(),
    max_seats: Number(document.getElementById("prSeats").value) || null,
    start_date: document.getElementById("prStart").value || null,
    reg_start: document.getElementById("prRegStart").value || null,
    reg_end: document.getElementById("prRegEnd").value || null,
    cert_authority: document.getElementById("prCertAuth").value.trim(),
    status: "published"
  });
  if (error) { alert("تعذر حفظ المشروع: " + error.message); return; }
  e.target.reset();
  closeModal("projectModal");
  await refreshAllData();
});

async function toggleProject(id, cur) {
  const { error } = await window.sb.from("projects").update({ status: cur === "published" ? "cancelled" : "published" }).eq("id", id);
  if (error) { alert("تعذر تحديث حالة المشروع: " + error.message); return; }
  await refreshAllData();
}

function renderAnnouncements() {
  document.getElementById("anActive").textContent = DB.announcements.filter(a => a.status === "active").length;
  document.getElementById("anArchived").textContent = DB.announcements.filter(a => a.status !== "active").length;
  document.getElementById("announceTbody").innerHTML = DB.announcements.map(a => `
    <tr>
      <td><strong>${a.title}</strong></td>
      <td><span class="badge b-purple">${a.target_group}</span></td>
      <td>${(a.created_at || "").slice(0, 10)}</td>
      <td><span class="badge ${a.status === "active" ? "b-green" : "b-red"}">${a.status === "active" ? "فعال" : "مؤرشف"}</span></td>
      <td><button class="btn btn-outline btn-sm" onclick="toggleAnnounce('${a.id}','${a.status}')">${a.status === "active" ? "أرشفة" : "تفعيل"}</button></td>
    </tr>
  `).join("") || '<tr><td colspan="5" style="text-align:center;">لا توجد إعلانات بعد</td></tr>';
}

document.getElementById("announceForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const { error } = await window.sb.from("announcements").insert({
    title: document.getElementById("anTitle").value.trim(),
    target_group: document.getElementById("anTarget").value,
    content: document.getElementById("anContent").value.trim(),
    status: "active"
  });
  if (error) { alert("تعذر نشر الإعلان: " + error.message); return; }
  e.target.reset();
  closeModal("announceModal");
  await refreshAllData();
});

async function toggleAnnounce(id, cur) {
  const { error } = await window.sb.from("announcements").update({ status: cur === "active" ? "archived" : "active" }).eq("id", id);
  if (error) { alert("تعذر تحديث حالة الإعلان: " + error.message); return; }
  await refreshAllData();
}

function renderComplaints() {
  document.getElementById("complaintsTbody").innerHTML = DB.complaints.map(c => {
    const user = DB.profiles.find(p => p.id === c.user_id);
    return `
      <tr>
        <td><strong>${user ? user.full_name : "مستخدم"}</strong></td>
        <td>${(c.created_at || "").slice(0, 10)}</td>
        <td>${(c.content || "").slice(0, 45)}...</td>
        <td><span class="badge ${c.admin_reply ? "b-green" : "b-gold"}">${c.admin_reply ? "تم الرد" : "بانتظار الرد"}</span></td>
        <td><button class="btn btn-primary btn-sm" onclick="openComplaintReply('${c.id}')">👁️ عرض والرد</button></td>
      </tr>
    `;
  }).join("") || '<tr><td colspan="5" style="text-align:center;">صندوق الشكاوى فارغ حالياً</td></tr>';
}

function openComplaintReply(id) {
  const c = DB.complaints.find(x => x.id === id);
  const user = DB.profiles.find(p => p.id === c.user_id);
  document.getElementById("detailTitle").textContent = "شكوى من: " + (user ? user.full_name : "مستخدم");
  document.getElementById("detailBody").innerHTML = `
    <div style="background:var(--purple-soft);padding:14px;border-radius:12px;margin-bottom:14px;">${c.content}</div>
    <div class="form-group">
      <label>الرد الإداري:</label>
      <textarea id="replyInput" rows="3" class="form-control">${c.admin_reply || ""}</textarea>
    </div>
    <button class="btn btn-primary" onclick="saveComplaintReply('${c.id}')">إرسال الرد</button>
  `;
  openModal("detailModal");
}

async function saveComplaintReply(id) {
  const reply = document.getElementById("replyInput").value.trim();
  const { error } = await window.sb.from("complaints").update({ admin_reply: reply, replied_at: new Date().toISOString() }).eq("id", id);
  if (error) { alert("تعذر حفظ الرد: " + error.message); return; }
  closeModal("detailModal");
  await refreshAllData();
}

function exportTableCSV(kind) {
  let rows = [];
  if (kind === "users") {
    rows = [
      ["الاسم", "الإيميل", "الواتساب", "الجامعة", "التخصص", "المنصب", "الحالة"],
      ...DB.profiles.map(u => [u.full_name, u.email, u.whatsapp || "", u.university || "", u.major || "", u.role, u.status])
    ];
  } else if (kind === "staff") {
    rows = [
      ["الاسم", "الإيميل", "الواتساب", "المنصب", "العهدة"],
      ...DB.profiles.filter(u => ["admin", "staff", "trainer"].includes(u.role)).map(u => [u.full_name, u.email, u.whatsapp || "", u.role, u.revenue_brought || 0])
    ];
  } else if (kind === "finance") {
    rows = [
      ["التاريخ", "النوع", "المبلغ", "التفاصيل"],
      ...DB.finance.map(f => [(f.created_at || "").slice(0, 10), f.tx_type, f.amount, f.details || ""])
    ];
  } else if (kind === "certs") {
    rows = [
      ["الرقم المرجعي", "الطالب", "النوع", "المساق", "الساعات", "التاريخ", "الحالة"],
      ...DB.certificates.map(c => [c.serial_id, c.student_name, c.cert_type, c.related_title, c.hours || "", c.issued_at, c.status])
    ];
  } else if (kind === "courses") {
    rows = [
      ["العنوان", "الساعات", "السعر", "المدرب", "المقاعد", "الحالة"],
      ...DB.courses.map(c => [c.title, c.hours, c.price || 0, c.trainer_name || "", c.max_seats || "", c.status])
    ];
  }
  const csv = "\uFEFF" + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  a.download = `BRISK-${kind}.csv`;
  a.click();
}

async function adminLogout() {
  await window.sb.auth.signOut();
  window.location.href = "./login.html";
}

initAdmin();
