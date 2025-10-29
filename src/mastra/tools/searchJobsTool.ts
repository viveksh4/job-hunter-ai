import { createTool } from "@mastra/core/tools";
import { z } from "zod";

export const searchJobsTool = createTool({
  id: "search-jobs",
  description: "Searches real job listings from Remotive API based on job title and location preferences.",
  
  inputSchema: z.object({
    jobTitle: z.string().describe("The job title or role to search for"),
    location: z.string().optional().describe("The preferred job location (optional, mostly remote jobs)"),
  }),

  outputSchema: z.object({
    jobs: z.array(z.object({
      title: z.string(),
      company: z.string(),
      location: z.string(),
      description: z.string(),
      url: z.string(),
      source: z.string(),
    })),
    meta: z.object({
      totalResults: z.number(),
      sourceAPI: z.string(),
    }),
  }),

  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("🌐 [SearchJobsTool] Fetching jobs from Remotive API", { query: context.jobTitle });

    try {
      const apiUrl = `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(context.jobTitle)}`;
      const response = await fetch(apiUrl);
      
      if (!response.ok) {
        throw new Error(`Remotive API error: ${response.status}`);
      }

      const data = await response.json();

      const jobs = (data.jobs || []).map((job: any) => ({
        title: job.title || "N/A",
        company: job.company_name || "Unknown Company",
        location: job.candidate_required_location || "Remote",
        description: job.description?.slice(0, 300) || "No description provided.",
        url: job.url,
        source: "Remotive",
      }));

      logger?.info(`✅ [SearchJobsTool] Found ${jobs.length} jobs from Remotive`);

      return {
        jobs,
        meta: {
          totalResults: jobs.length,
          sourceAPI: "Remotive",
        },
      };
    } catch (error: any) {
      logger?.error("❌ [SearchJobsTool] Error fetching jobs", { error: error.message });
      throw error;
    }
  },
});
