import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { openai } from "@ai-sdk/openai";
import { generateObject } from "ai";

export const matchJobsTool = createTool({
  id: "match-jobs",
  description: "Uses AI to match and score jobs against the user's resume, returning relevance scores and match reasons",
  
  inputSchema: z.object({
    jobs: z.array(z.object({
      title: z.string(),
      company: z.string(),
      location: z.string(),
      description: z.string(),
      url: z.string(),
      source: z.string(),
    })).describe("Array of job listings to match against the resume"),
    resume: z.string().describe("User's resume text"),
  }),
  
  outputSchema: z.object({
    matchedJobs: z.array(z.object({
      title: z.string(),
      company: z.string(),
      location: z.string(),
      description: z.string(),
      url: z.string(),
      source: z.string(),
      matchScore: z.number().describe("Relevance score from 0-100"),
      matchReason: z.string().describe("Why this job is a good or poor match"),
    })),
  }),

  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🎯 [MatchJobsTool] Starting job matching', { 
      jobCount: context.jobs.length,
      resumeLength: context.resume.length
    });

    try {
      const matchedJobs: Array<{
        title: string;
        company: string;
        location: string;
        description: string;
        url: string;
        source: string;
        matchScore: number;
        matchReason: string;
      }> = [];

      logger?.info('🤖 [MatchJobsTool] Using AI to score jobs');

      // Process jobs in batches to avoid token limits
      const batchSize = 5;
      for (let i = 0; i < context.jobs.length; i += batchSize) {
        const batch = context.jobs.slice(i, i + batchSize);
        
        logger?.info(`📊 [MatchJobsTool] Processing batch ${Math.floor(i / batchSize) + 1} of ${Math.ceil(context.jobs.length / batchSize)}`);

        const batchJobsString = batch.map((job, idx) => 
          `Job ${idx + 1}:
Title: ${job.title}
Company: ${job.company}
Location: ${job.location}
Description: ${job.description.substring(0, 500)}
`
        ).join('\n\n');

        const prompt = `You are an expert job matcher. Analyze the following jobs against the candidate's resume and provide a match score (0-100) and brief reason for each job.

Resume:
${context.resume.substring(0, 2000)}

Jobs to analyze:
${batchJobsString}

For each job, provide:
1. A match score from 0-100 (100 being perfect match)
2. A brief reason explaining why it's a good or poor match

Consider:
- Skills alignment
- Experience level
- Job requirements vs candidate qualifications
- Career progression fit`;

        const result = await generateObject({
          model: openai("gpt-4o"),
          schema: z.object({
            matches: z.array(z.object({
              jobIndex: z.number(),
              matchScore: z.number().min(0).max(100),
              matchReason: z.string(),
            })),
          }),
          prompt,
        });

        // Combine results with original job data
        for (const match of result.object.matches) {
          const originalJob = batch[match.jobIndex];
          if (originalJob) {
            matchedJobs.push({
              ...originalJob,
              matchScore: match.matchScore,
              matchReason: match.matchReason,
            });
          }
        }
      }

      // Sort by match score descending
      matchedJobs.sort((a, b) => b.matchScore - a.matchScore);

      logger?.info(`✅ [MatchJobsTool] Matching completed`, {
        totalJobs: matchedJobs.length,
        topScore: matchedJobs[0]?.matchScore,
        averageScore: Math.round(matchedJobs.reduce((sum, job) => sum + job.matchScore, 0) / matchedJobs.length)
      });
      
      return { matchedJobs };
    } catch (error) {
      logger?.error('❌ [MatchJobsTool] Error during job matching', { error });
      throw error;
    }
  },
});
