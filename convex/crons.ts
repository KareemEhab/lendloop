import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Spec 005 section 3: resend or fail what n8n never finished.
crons.interval("sweep stuck deliveries", { minutes: 10 }, internal.deliveries.sweepStuck);

export default crons;
