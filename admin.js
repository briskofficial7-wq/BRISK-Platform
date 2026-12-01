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
  const { data: { session }, error: sessionError } = await window.sb.auth.getSession();
  if (sessionError || !session) {
    window.location.href = "./login.html";
    return;
  }

  const { data: me, error: profileError } = await window.sb
    .from("profiles")
    .select("id, full_name, email, role, status")
    .eq("id", session.user.id)
    .single();

  if (profileError || !me) {
    alert("تعذر التحقق من بيانات الحساب في قاعدة البيانات. تأكد من صلاحيات القراءة (RLS) على جدول profiles.");
    window.location.href = "./dashboard.html";
    return;
  }

  const isAuthorized =
    me.status === "active" &&
    (me.role === "admin" || me.role === "staff");

  if (!isAuthorized) {
    alert("عذراً، هذه الصفحة مخصصة لإدارة شركة بريسك فقط.");
    window.location.href = "./dashboard.html";
    return;
  }

  const roleLabel = me.role === "admin" ? "مدير النظام" : "موظف";
  document.getElementById("adminUserLabel").textContent = `مرحباً، ${me.full_name \vert{}\vert{} me.email} (${roleLabel})`;

  const certDateInput = document.getElementById("cDate");
  if (certDateInput) {
    certDateInput.value = new Date().toISOString().split("T")[0];
  }

  await refreshAllData();
}

async function refreshAllData() {
  const [p, c, pr, ce, an, co, fi] = await Promise.all([
    window.sb.from("profiles").select("*").order("created_at", { ascending: false }),
    window.sb.from("courses").select("*").order("created_at", { ascending: false }),
    window.sb.from("projects").select("*").order("created_at", { ascending: false }),
    window.sb.from("certificates").select("*").order("issued_at", { ascending: false }),
    window.sb.from("announcements").select("*").order("created_at", { ascending: false }),
    window.sb.from("complaints").select("*").order("created_at", { ascending: false }),
    window.sb.from("financial_transactions").select("*").order("created_at", { ascending: false }),
  ]);

  DB.profiles = p.data || [];
  DB.courses = c.data || [];
  DB.projects = pr.data || [];
  DB.certificates = ce.data || [];
  DB.announcements = an.data || [];
  DB.complaints = co.data || [];
  DB.finance = fi.data || [];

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
  if (error) {
    alert("تعذر تحديث المنصب: " + error.message);
    return;
  }
  await refreshAllData();
}

async function toggleUserStatus(id, cur) {
  const next = cur === "active" ? "disabled" : "active";
  const { error } = await window.sb.from("profiles").update({ status: next }).eq("id", id);
  if (error) {
    alert("تعذر تحديث حالة الحساب: " + error.message);
    return;
  }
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
    <p><strong>الكلية / التخصص:</strong> ${u.faculty \vert{}\vert{} "—"} — ${u.major || "—"}</p>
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
        <button class="btn btn-gold btn-sm" onclick="editStaffRevenue('${s.id}',${Number(s.revenue_brought || 0)})">تعديل العهدة</button>
        <button class="btn btn-outline btn-sm" onclick="viewUser('${s.id
