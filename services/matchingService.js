import { defaultWeights } from "../models/Fair.js";

const synonyms = new Map(Object.entries({
  js: "javascript", "react.js": "react", reactjs: "react", node: "node.js", nodejs: "node.js",
  "express.js": "express", ts: "typescript", py: "python", ml: "machine learning",
  "deep-learning": "deep learning", postgres: "postgresql", "next.js": "nextjs", next: "nextjs",
  k8s: "kubernetes", "c sharp": "c#", csharp: "c#", dotnet: ".net", "asp.net": ".net",
  "react-native": "react native", tf: "tensorflow", "scikit-learn": "sklearn", ui: "ui design",
  ux: "ux research", "rest api": "rest", "rest apis": "rest", "ci/cd": "devops", mysql: "sql",
}));
const stop = new Set(("the and for with that this from into using based system your their have will " +
  "able build design develop strong experience work team about across within platform application students student").split(" "));

export function norm(value) {
  const key = value.trim().toLowerCase();
  return synonyms.get(key) ?? key;
}

function tokens(text) {
  return new Set(text.toLowerCase().split(/[^a-z0-9.#+]+/).map(norm).filter(w => w.length > 2 && !stop.has(w)));
}

export function scoreStudentForJob(student, job, weights = defaultWeights) {
  const known = new Set(student.skills.map(norm));
  const required = new Map();
  for (const label of job.skills) if (!required.has(norm(label))) required.set(norm(label), label);
  const matchedSkills = [], missingSkills = [];
  for (const [key, label] of required) (known.has(key) ? matchedSkills : missingSkills).push(label);
  const project = student.fyp;
  const projectWords = tokens([project?.title, project?.abstract, ...(project?.stack ?? [])].join(" "));
  const jobWords = tokens([job.title, job.description, ...job.skills].join(" "));
  const overlap = [...jobWords].filter(word => projectWords.has(word)).length;
  const certs = student.certifications.map(c => c.toLowerCase());
  const wanted = job.certifications ?? [];
  const hits = wanted.filter(c => certs.some(s => s.includes(c.toLowerCase()))).length;
  const ratios = {
    skills: matchedSkills.length / Math.max(1, required.size),
    cgpa: job.minCgpa ? Math.min(student.cgpa / job.minCgpa, 1) : 1,
    fyp: project?.title ? Math.min(1, overlap / Math.max(3, Math.round(required.size * 0.8))) : 0,
    certs: Math.min(1, wanted.length ? hits / Math.min(3, wanted.length) : certs.length / 3),
  };
  let sum = 0;
  const scoreBreakdown = {};
  for (const [key, ratio] of Object.entries(ratios)) {
    scoreBreakdown[key] = Math.round(ratio * 100);
    sum += ratio * weights[key];
  }
  return { score: Math.min(99, Math.round(sum)), scoreBreakdown, matchedSkills, missingSkills };
}

export function bestMatch(student, jobs, weights) {
  let best;
  for (const job of jobs) {
    const result = scoreStudentForJob(student, job, weights);
    if (!best || result.score > best.score) best = { ...result, jobId: job._id, jobTitle: job.title };
  }
  return best ?? { score: 0, jobId: null, scoreBreakdown: { skills: 0, cgpa: 0, fyp: 0, certs: 0 } };
}
