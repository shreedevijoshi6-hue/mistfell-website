// MistFell frontend connector. Replace the two placeholders with your Supabase
// Project URL and anon/public key. NEVER put a service_role key in this file.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "YOUR_SUPABASE_PROJECT_URL";
const SUPABASE_ANON_KEY = "YOUR_SUPABASE_ANON_PUBLIC_KEY";
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const modal = document.getElementById("login-modal");
const form = document.getElementById("login-form");
const roleSelect = document.getElementById("user-role");
const message = document.getElementById("login-message");

function say(text, good = false) {
  if (!message) return;
  message.textContent = text;
  message.style.color = good ? "#28613d" : "#a04b36";
}

function getCredentials() {
  return {
    email: form.querySelector('input[type="email"]')?.value.trim() || "",
    password: form.querySelector('input[type="password"]')?.value || ""
  };
}

// Add a registration toggle to the existing login popup.
let mode = "login";
const toggle = document.createElement("button");
toggle.type = "button";
toggle.textContent = "New here? Create a Public account";
toggle.className = "btn";
toggle.style.cssText = "width:100%;margin-top:8px;background:#eaf0e5;";
form.insertAdjacentElement("afterend", toggle);

toggle.addEventListener("click", () => {
  mode = mode === "login" ? "signup" : "login";
  const submit = form.querySelector('button[type="submit"]');
  submit.textContent = mode === "login" ? "Continue" : "Create account";
  toggle.textContent = mode === "login"
    ? "New here? Create a Public account"
    : "Already registered? Sign in";
  say(mode === "signup"
    ? "New accounts start with Public access. Higher access categories require approval."
    : "Sign in using your registered email and password.");
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const { email, password } = getCredentials();
  const selectedRole = roleSelect?.value || "";
  const requestedRole = selectedRole || "Public";

  if (!email || !password) return say("Enter your email and password.");
  if (password.length < 8 && mode === "signup") {
    return say("Please use a password with at least 8 characters.");
  }

  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;

  try {
    if (mode === "signup") {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name: email.split("@")[0] } }
      });
      if (error) throw error;

      if (data.user && data.session && requestedRole !== "Public" && requestedRole !== "Admin") {
        // User is still Public until an administrator approves the request.
        const { error: requestError } = await supabase
          .from("access_requests")
          .insert({ user_id: data.user.id, requested_role: requestedRole });
        if (requestError) console.warn("Access request could not be submitted:", requestError.message);
      }
      const extra = requestedRole === "Admin"
        ? " Admin permissions can only be assigned directly by the platform owner."
        : (requestedRole !== "Public" && !data.session
          ? " After confirming your email, sign in and select your requested category to submit an access request."
          : " Any higher access category requires administrator approval.");
      say("Registration submitted. Check your email if confirmation is enabled. Your account starts with Public access." + extra, true);
    } else {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role, display_name")
        .eq("id", data.user.id)
        .single();
      if (profileError) throw profileError;

      if (selectedRole && selectedRole !== "Public" && selectedRole !== "Admin" && selectedRole !== profile.role) {
        const { error: requestError } = await supabase
          .from("access_requests")
          .upsert({ user_id: data.user.id, requested_role: selectedRole }, { onConflict: "user_id,requested_role" });
        if (requestError) throw requestError;
        say(`Signed in with ${profile.role} access. Your request for ${selectedRole} access has been submitted for administrator review.`, true);
      } else {
        say(`Welcome to MistFell${profile.display_name ? ", " + profile.display_name : ""}. Access: ${profile.role}.`, true);
        window.dispatchEvent(new CustomEvent("mistfell:signed-in", { detail: { user: data.user, profile } }));
      }
    }
  } catch (error) {
    say(error.message || "Authentication failed. Please try again.");
  } finally {
    submit.disabled = false;
  }
});

// Create a library section before Contact and load published herb records.
function addLibrarySection() {
  if (document.getElementById("mistfell-library")) return;
  const contact = document.getElementById("contact");
  if (!contact) return;
  const section = document.createElement("section");
  section.id = "mistfell-library";
  section.className = "plants";
  section.innerHTML = `
    <div class="eyebrow">MistFell Research Database</div>
    <h2 class="section-title">Medicinal Intelligence Library</h2>
    <p class="intro">Explore plant origins, phytochemicals and biological mechanisms. Research summaries are educational and distinguish experimental findings from established clinical evidence.</p>
    <input id="herb-search" type="search" placeholder="Search herbs or compounds..." aria-label="Search herbs"
      style="width:100%;max-width:520px;padding:13px;border:1px solid #ccd7ca;border-radius:5px;margin-bottom:24px;">
    <div id="herb-grid" class="plant-grid"><p>Loading research records...</p></div>
  `;
  contact.parentNode.insertBefore(section, contact);
}
addLibrarySection();

let allHerbs = [];
function renderHerbs(items) {
  const grid = document.getElementById("herb-grid");
  if (!grid) return;
  if (!items.length) {
    grid.innerHTML = "<p>No matching herb records found.</p>";
    return;
  }
  grid.innerHTML = items.map((h) => `
    <article class="plant">
      <h3>${escapeHTML(h.common_name)}</h3>
      <p><em>${escapeHTML(h.scientific_name)}</em> · ${escapeHTML(h.family || "")}</p>
      <p><strong>Origin:</strong> ${escapeHTML(h.origin || "")}</p>
      <p><strong>Plant part:</strong> ${escapeHTML(h.plant_parts || "")}</p>
      <p><strong>Key compounds:</strong> ${escapeHTML((h.key_compounds || []).join(", "))}</p>
      <p><strong>Inside the body:</strong> ${escapeHTML(h.body_research || "")}</p>
      <p><strong>Proposed mechanisms:</strong> ${escapeHTML(h.mechanisms || "")}</p>
      <p><strong>Evidence:</strong> ${escapeHTML(h.evidence_level || "")}</p>
      <p><strong>Limitations:</strong> ${escapeHTML(h.research_limitations || "")}</p>
      <p><strong>Safety:</strong> ${escapeHTML(h.safety_notes || "")}</p>
      <p><strong>References:</strong> ${(h.references || []).map(r =>
        `<a href="${escapeHTML(safeURL(r.url))}" target="_blank" rel="noopener noreferrer">${escapeHTML(r.title)}</a>`
      ).join(" · ")}</p>
    </article>
  `).join("");
}
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));
}
function safeURL(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" ? u.href : "#";
  } catch { return "#"; }
}

async function loadHerbs() {
  const { data, error } = await supabase
    .from("herbs")
    .select("slug,common_name,scientific_name,family,origin,plant_parts,key_compounds,body_research,mechanisms,evidence_level,research_limitations,safety_notes,references")
    .eq("published", true)
    .order("common_name");
  if (error) {
    const grid = document.getElementById("herb-grid");
    if (grid) grid.textContent = "Research library is temporarily unavailable. Please try again later.";
    console.error(error);
    return;
  }
  allHerbs = data || [];
  renderHerbs(allHerbs);
}
loadHerbs();

document.getElementById("herb-search")?.addEventListener("input", (event) => {
  const q = event.target.value.toLowerCase().trim();
  renderHerbs(allHerbs.filter(h =>
    [h.common_name, h.scientific_name, h.family, h.origin,
     ...(h.key_compounds || [])].join(" ").toLowerCase().includes(q)
  ));
});

// Expose only sign-out; do not expose privileged credentials.
window.mistfellSignOut = async () => {
  const { error } = await supabase.auth.signOut();
  if (error) say(error.message);
  else say("You have signed out.", true);
};
