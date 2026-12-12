import Interaction, { stages } from "../../models/Interaction.js";
import Slot from "../../models/InterviewSlot.js";
import Job from "../../models/Job.js";
import Stall from "../../models/Stall.js";
import Interview from "../../models/Interview.js";
import { currentFair, live } from "../../services/fairs.js";
import { visible, publicCandidate } from "../../services/candidates.js";
import { interviewPipeline } from "../../services/interviews.js";
import { fields, ensure } from "../../validators/recruiter.js";
import respond from "../../utils/respond.js";
import asyncHandler from "../../utils/asyncHandler.js";

const counts = key => [
  { $group: { _id: key, count: { $sum: 1 } } },
  { $sort: { count: -1, _id: 1 } },
  { $project: { _id: 0, name: "$_id", count: 1 } },
];
const byDepartment = counts("$profile.department");
const ranked = (sort, limit) => [{ $sort: sort }, { $limit: limit }, { $project: publicCandidate }];
const top = limit => ranked({ score: -1, _id: 1 }, limit);
const recent = ranked({ consentAt: -1, _id: -1 }, 10);

async function context(req) {
  const { fairId } = fields(req.query, ["fairId"]);
  const fair = await currentFair(req.scope.universityId, fairId);
  return { fair, filter: { fairId: fair?._id ?? null } };
}

async function interviewStats(scope, filter) {
  const entries = await Interview.aggregate([...interviewPipeline(scope, filter), ...counts("$status")]);
  const countsByStatus = { invited: 0, scheduled: 0, completed: 0, declined: 0, cancelled: 0 };
  for (const row of entries) countsByStatus[row.name] = row.count;
  return { ...countsByStatus, upcoming: countsByStatus.scheduled + countsByStatus.invited };
}

function statusCounts(entries) {
  const result = Object.fromEntries(stages.map(status => [status, 0]));
  for (const row of entries) result[row.name] = row.count;
  return result;
}

export const dashboard = asyncHandler(async (req, res) => {
  const { fair, filter } = await context(req);
  const [jobStats, [activity], interviews, stall, slots] = await Promise.all([
    Job.aggregate([{ $match: { ...req.scope, deletedAt: null } }, ...counts("$status")]),
    Interaction.aggregate([...visible(req.scope, filter), { $facet: {
      counts: counts("$status"), recent, top: top(5),
    } }]),
    interviewStats(req.scope, filter),
    Stall.findOne({ ...req.scope, ...filter }, "number zone qrStatus requestedAt"),
    Slot.countDocuments({ ...req.scope, ...filter }),
  ]);
  const jobs = { active: 0, paused: 0 };
  for (const item of jobStats) jobs[item.name] = item.count;
  const candidates = statusCounts(activity.counts);
  candidates.total = Object.values(candidates).reduce((a, b) => a + b, 0);
  const { industry, city, website, about, size, perks } = req.company;
  const checks = { industry: !!industry, city: !!city, website: !!website, about: !!about, size: !!size, perks: !!perks.length };
  const percent = Math.round(100 * Object.values(checks).filter(Boolean).length / Object.keys(checks).length);
  respond(res, { fair, stall, jobs, candidates, interviews, slots, recent: activity.recent,
    top: activity.top, profile: { checks, percent } });
});

export const leaderboard = asyncHandler(async (req, res) => {
  const { fair, filter } = await context(req);
  const ended = fair?.status === "ended" || (fair?.status === "live" && fair.endsAt <= new Date());
  ensure(fair && (live(fair) || ended), "Live dashboard unavailable.", 403);
  const pipeline = visible(req.scope, filter);
  // Pipeline work can continue after a fair ends. Freeze the live board at closing time.
  if (ended) pipeline.push({ $set: { status: { $last: { $map: {
    input: { $filter: { input: "$history", cond: { $lte: ["$$this.at", fair.closedAt && fair.closedAt < fair.endsAt ? fair.closedAt : fair.endsAt] } } },
    in: "$$this.status",
  } } } } });
  const [stats] = await Interaction.aggregate([...pipeline, { $facet: {
    leaderboard: top(100), recent, byDepartment, skills: [{ $project: { skills: { $setUnion: ["$profile.skills", []] } } }, { $unwind: "$skills" }, ...counts("$skills")],
    total: [{ $count: "value" }],
  } }]);
  const total = stats.total[0]?.value ?? 0;
  const heatmap = stats.skills.map(({ name, count }) => ({ name, count, percent: Math.round(count * 100 / total) }));
  respond(res, { fair, mode: ended ? "ended" : fair.status, total, heatmap,
    leaderboard: stats.leaderboard, recent: stats.recent, byDepartment: stats.byDepartment });
});

const timeline = unit => [
  { $group: { _id: { $dateTrunc: { date: "$consentAt", unit, timezone: "Asia/Karachi" } }, count: { $sum: 1 } } },
  { $sort: { _id: 1 } },
  { $project: { _id: 0, start: "$_id", count: 1 } },
];

export const analytics = asyncHandler(async (req, res) => {
  const { fair, filter } = await context(req);
  const [stats] = await Interaction.aggregate([...visible(req.scope, filter), { $facet: {
    byDepartment, daily: timeline("day"), hourly: timeline("hour"), byStatus: counts("$status"),
    funnel: [{ $project: { reached: { $setUnion: ["$history.status", []] } } }, { $unwind: "$reached" }, ...counts("$reached")],
    skills: [{ $unwind: "$matchedSkills" }, ...counts("$matchedSkills"), { $limit: 20 }],
    distribution: [{ $bucket: { groupBy: "$score", boundaries: [0, 40, 60, 80, 100] } },
      { $project: { _id: 0, min: "$_id", count: 1 } }],
    jobs: [{ $group: { _id: "$jobId", title: { $first: "$jobTitle" }, shares: { $sum: 1 }, average: { $avg: "$score" },
      shortlisted: { $sum: { $cond: [{ $in: ["shortlisted", "$history.status"] }, 1, 0] } } } },
      { $project: { _id: 0, jobId: "$_id", title: 1, shares: 1, average: 1, shortlisted: 1 } }],
  } }]);
  respond(res, { fair, ...stats, byStatus: statusCounts(stats.byStatus), funnel: statusCounts(stats.funnel),
    interviews: await interviewStats(req.scope, filter) });
});
