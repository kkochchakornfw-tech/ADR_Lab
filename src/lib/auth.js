/**
 * Staff sign-in.
 *
 * This app has no server, so accounts live here and are checked in the browser.
 * That keeps casual users out of the screen, but anyone who opens the source can
 * read this list: it is not real security. When the hospital connects the app to
 * its own login service, replace `checkLogin` with a call to that service.
 *
 * Add one line per pharmacist. `id` is the employee number, `name` is what gets
 * filled into "เภสัชกรผู้ติดตาม". `role: "admin"` can open the drug settings page.
 */
export const STAFF = [
  { id: "000001", password: "demo", name: "ภก.ทดสอบ ระบบ", role: "admin" },
  { id: "000002", password: "demo", name: "ภญ.ทดสอบ เจ้าหน้าที่", role: "staff" },
];

const SESSION_KEY = "adr_app_session";

export function checkLogin(id, password) {
  const u = STAFF.find((s) => s.id === id.trim() && s.password === password);
  return u ? { id: u.id, name: u.name, role: u.role || "staff" } : null;
}

export const isAdmin = (user) => !!user && user.role === "admin";

export function loadSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    const u = raw ? JSON.parse(raw) : null;
    /* the role always comes from STAFF, so a changed role applies without signing in again */
    const staff = u && STAFF.find((x) => x.id === u.id);
    return staff ? { ...u, role: staff.role || "staff" } : null;
  } catch {
    return null;
  }
}

export function saveSession(user) {
  try {
    if (user) sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* private mode: stay signed in for this tab only */
  }
}
