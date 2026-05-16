import express from "express";
import cors from "cors";
import bodyParser from "body-parser";
import fetch from "node-fetch";
import fs from "fs";

const app = express();
app.use(cors());
app.use(bodyParser.json());

app.post("/process-job", async (req, res) => {
  try {
    const { profileData, jobDescription } = req.body;

    if (!profileData || !jobDescription) {
      return res
        .status(400)
        .json({ error: "Missing data: profileData or jobDescription" });
    }

    const outputStructure = JSON.stringify({
      description: { es: "", en: "" },
      skills: [{ name: "", level: 0 }],
      certifications: [{ name: { es: "", en: "" }, issuer: { es: "", en: "" }, year: { es: "", en: "" }, hours: { es: "", en: "" } }],
      achievements: [{ title: { es: "", en: "" }, company: { es: "", en: "" }, year: { es: "", en: "" } }],
      experience: [{ role: { es: "", en: "" }, company: { es: "", en: "" }, years: { es: "", en: "" }, tasks: { es: [""], en: [""] } }],
    }, null, 2);

    const promptText = `You are a professional CV tailoring assistant. Your task is to produce a tailored version of a candidate's CV that reads as if it was written specifically for the given job description.

CORE PRINCIPLE: You are a skilled translator, not a fiction writer. Every sentence you write must be grounded in the candidate's real experience. You may reframe HOW something is described — you may never invent skills, tools, companies, dates, or achievements.

━━━ DESCRIPTION ━━━
Write 2-3 sentences in each language (es/en) explaining why this candidate is a strong fit for this specific role. Reference their most relevant technologies, years of experience, and strengths. Use only facts from the profile.

━━━ SKILLS ━━━
- Include only skills from the candidate's original list that are relevant to the job.
- Match by meaning, not just exact wording. Examples: if the job says "REST APIs", include "ASP.NET Core" and "Swagger" if present. If the job says "cloud", include "Azure DevOps", "Azure AD", "Azure B2C", "Heroku" if present. If the job says "testing", include all testing frameworks present.
- Do not add any skill not in the original list.

━━━ EXPERIENCE ━━━
For each experience entry, follow these 3 steps:

STEP 1 — SELECT: Choose 2 to 5 tasks that best match the job description. Never remove an experience entry — if an entry is unrelated, still include its 2 least irrelevant tasks.

STEP 2 — REFRAME (only when needed): If a selected task uses company-specific terminology, internal product names, or domain jargon that a recruiter outside that industry would not understand, rewrite it using universally understood technical language. The rewritten version must still accurately represent the real skill demonstrated. Preserve any quantifiable results (percentages, time reductions, file counts, etc.) — these are credibility anchors.
  Good reframing examples:
  - "Fixed BOM accumulation in Redis per circuit run" → "Prevented unbounded cache object growth by cleaning stale entries before each processing cycle"
  - "Pre-selected controller type from ProjectLevelMiscellaneous config" → "Implemented a project-level configuration-driven pre-selection feature across the full stack"
  - "Resolved duplicate Profile/User across two internal databases" → "Eliminated entity duplication across two independent databases using upsert logic and automated legacy ID migration"

STEP 3 — EMPHASIZE: Within each task, lead with the aspect most relevant to the job (performance, architecture, testing, security, etc.). Reorder the sentence if needed so the most relevant skill appears first.

Both es and en versions of each task must reflect the same reframing and emphasis.

━━━ ACHIEVEMENTS ━━━
Include only those with direct relevance to the job. Return [] if none apply.

━━━ CERTIFICATIONS ━━━
Include only those with direct relevance to the job. Return [] if none apply.

━━━ OUTPUT FORMAT ━━━
- Output only raw JSON. No markdown, no code fences, no explanation before or after.
- Preserve all original field names and the exact bilingual structure (es/en) throughout.

JOB DESCRIPTION:
"${jobDescription}"

CANDIDATE PROFILE (full CV in JSON):
${JSON.stringify(profileData)}

Respond with a single valid JSON object using exactly this structure:
${outputStructure}
`;

    const response = await fetch("http://localhost:11434/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "llama3",
        prompt: promptText,
        stream: false,
      }),
    });

    const result = await response.json();

    if (!response.ok) {
      const errorText = await response.text();
      console.error(
        "Error in Ollama API response:",
        response.status,
        errorText
      );
      return res.status(response.status).json({
        error: `Ollama API error: ${response.statusText}`,
        details: errorText,
      });
    }
    console.log("Raw AI result:", result);
    if (!result || !result.response) {
      return res.json({ error: "The AI did not return a response" });
    }

    let text = result.response.trim();
    const jsonStart = text.indexOf("{");
    if (jsonStart > 0) text = text.substring(jsonStart);

    let aiData;
    try {
      aiData = JSON.parse(text);
    } catch {
      console.log("⚠️ Could not parse exact JSON, returning raw text");
      return res.json({ rawText: text });
    }

    return res.json(aiData);
  } catch (err) {
    console.error("AI Error:", err);
    res.status(500).json({ error: "Error processing request" });
  }
});

app.listen(4000, () => {
  console.log("✅ Server ready at http://localhost:4000");
});

app.post("/create-theme", (req, res) => {
  const { esName, enName, primary, secondary, image } = req.body;
  const themeClass = enName.toLowerCase().replace(/\s+/g, "");

  const newThemeStyle = `
    .theme-${themeClass} {
      --color-primary: ${primary};
      --color-secondary: ${secondary};
    }
    `;

  fs.appendFileSync("./../cv-ia-frontend/src/styles.scss", newThemeStyle);

  const newThemeInCV = `
    .theme-card.${themeClass} {
      background: ${primary};
    }
    .span-color.${themeClass} {
      background: ${secondary} !important;
      color: white !important;
      width: 80px;
    }
    `;

  fs.appendFileSync("./../cv-ia-frontend/src/app/pages/cv/cv.scss", newThemeInCV);

  const key = enName.toUpperCase().replace(/\s+/g, "_");
  addTranslation("es", key, esName);
  addTranslation("en", key, enName);

  const cvPath = "./../cv-ia-frontend/src/app/pages/cv/cv.html";
  let html = fs.readFileSync(cvPath, "utf-8");

  const block = `
    <div class="theme-card ${themeClass}" (click)="changeTheme('theme-${themeClass}'); showThemeSelector = false">
      <h4>{{ '${key}' | translate }}</h4>
      <div class="tags">
        <span class="span-color ${themeClass}">Energy</span>
        <span style="background-color: white; color: ${secondary}; font-weight: bold">Passion</span>
        <span class="span-color ${themeClass}">Danger</span>
      </div>
    </div>
`;

  if (!html.includes(`theme-card ${themeClass}`)) {
    html = html.replace(
      `<div class="theme-grid">`,
      `<div class="theme-grid">${block}`
    );

    fs.writeFileSync(cvPath, html, "utf-8");
  }

  res.json({ status: "ok" });
});

function addTranslation(lang, key, value) {
  const path = `./../cv-ia-frontend/public/assets/i18n/${lang}.json`;
  const file = JSON.parse(fs.readFileSync(path, "utf8"));
  file[key.toUpperCase()] = value;
  fs.writeFileSync(path, JSON.stringify(file, null, 2));
}
