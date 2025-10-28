import { createStep, createWorkflow } from "../inngest";
import { z } from "zod";
import { searchJobsTool } from "../tools/searchJobsTool";
import { matchJobsTool } from "../tools/matchJobsTool";
import { customizeResumeTool } from "../tools/customizeResumeTool";
import { sendSlackNotificationTool } from "../tools/sendSlackNotificationTool";
import { sendEmailNotificationTool } from "../tools/sendEmailNotificationTool";
import { RuntimeContext } from "@mastra/core/di";
import { db } from "../../../server/storage";
import { jobs } from "../../../shared/schema";
import { eq } from "drizzle-orm";

const runtimeContext = new RuntimeContext();

const step1SearchJobs = createStep({
  id: "search-jobs-step",
  description: "Search for jobs across multiple job boards",
  
  inputSchema: z.object({}),
  
  outputSchema: z.object({
    jobs: z.array(z.object({
      title: z.string(),
      company: z.string(),
      location: z.string(),
      description: z.string(),
      url: z.string(),
      source: z.string(),
    })),
  }),

  execute: async ({ mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🚀 [Step 1] Starting job search');

    const jobTitle = process.env.JOB_TITLE_PREFERENCE || "Software Engineer";
    const location = process.env.JOB_LOCATION_PREFERENCE || "Remote";

    const result = await searchJobsTool.execute({
      context: { jobTitle, location },
      runtimeContext,
      mastra,
    });

    logger?.info(`✅ [Step 1] Found ${result.jobs.length} jobs`);

    return { jobs: result.jobs };
  },
});

const step2FilterDuplicates = createStep({
  id: "filter-duplicates-step",
  description: "Filter out jobs that have already been seen",
  
  inputSchema: z.object({
    jobs: z.array(z.object({
      title: z.string(),
      company: z.string(),
      location: z.string(),
      description: z.string(),
      url: z.string(),
      source: z.string(),
    })),
  }),
  
  outputSchema: z.object({
    newJobs: z.array(z.object({
      title: z.string(),
      company: z.string(),
      location: z.string(),
      description: z.string(),
      url: z.string(),
      source: z.string(),
    })),
  }),

  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔍 [Step 2] Filtering duplicate jobs');

    const newJobs: typeof inputData.jobs = [];

    for (const job of inputData.jobs) {
      // Create a unique job ID from URL
      const jobId = Buffer.from(job.url).toString('base64').substring(0, 50);

      // Check if job already exists in database
      const existingJob = await db.query.jobs.findFirst({
        where: eq(jobs.jobId, jobId),
      });

      if (!existingJob) {
        newJobs.push(job);
      }
    }

    logger?.info(`✅ [Step 2] ${newJobs.length} new jobs found (filtered ${inputData.jobs.length - newJobs.length} duplicates)`);

    return { newJobs };
  },
});

const step3MatchJobs = createStep({
  id: "match-jobs-step",
  description: "Match jobs against user resume using AI",
  
  inputSchema: z.object({
    newJobs: z.array(z.object({
      title: z.string(),
      company: z.string(),
      location: z.string(),
      description: z.string(),
      url: z.string(),
      source: z.string(),
    })),
  }),
  
  outputSchema: z.object({
    matchedJobs: z.array(z.object({
      title: z.string(),
      company: z.string(),
      location: z.string(),
      description: z.string(),
      url: z.string(),
      source: z.string(),
      matchScore: z.number(),
      matchReason: z.string(),
    })),
  }),

  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🎯 [Step 3] Matching jobs against resume');

    if (inputData.newJobs.length === 0) {
      logger?.info('ℹ️ [Step 3] No new jobs to match');
      return { matchedJobs: [] };
    }

    const resume = process.env.USER_RESUME || "";

    const result = await matchJobsTool.execute({
      context: {
        jobs: inputData.newJobs,
        resume,
      },
      runtimeContext,
      mastra,
    });

    // Filter for jobs with match score > 50
    const relevantJobs = result.matchedJobs.filter(job => job.matchScore > 50);

    logger?.info(`✅ [Step 3] ${relevantJobs.length} jobs matched with score > 50`);

    return { matchedJobs: relevantJobs };
  },
});

const step4CustomizeResumes = createStep({
  id: "customize-resumes-step",
  description: "Customize resumes for top matched jobs",
  
  inputSchema: z.object({
    matchedJobs: z.array(z.object({
      title: z.string(),
      company: z.string(),
      location: z.string(),
      description: z.string(),
      url: z.string(),
      source: z.string(),
      matchScore: z.number(),
      matchReason: z.string(),
    })),
  }),
  
  outputSchema: z.object({
    jobsWithResumes: z.array(z.object({
      title: z.string(),
      company: z.string(),
      location: z.string(),
      url: z.string(),
      matchScore: z.number(),
      matchReason: z.string(),
      customizedResume: z.string().optional(),
    })),
  }),

  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('📝 [Step 4] Customizing resumes for top jobs');

    if (inputData.matchedJobs.length === 0) {
      logger?.info('ℹ️ [Step 4] No jobs to customize resumes for');
      return { jobsWithResumes: [] };
    }

    const resume = process.env.USER_RESUME || "";
    const topJobs = inputData.matchedJobs.slice(0, 5); // Customize for top 5 jobs

    const jobsWithResumes = await Promise.all(
      topJobs.map(async (job) => {
        try {
          const result = await customizeResumeTool.execute({
            context: {
              resume,
              jobTitle: job.title,
              jobDescription: job.description,
            },
            runtimeContext,
            mastra,
          });

          return {
            title: job.title,
            company: job.company,
            location: job.location,
            url: job.url,
            matchScore: job.matchScore,
            matchReason: job.matchReason,
            customizedResume: result.customizedResume,
          };
        } catch (error) {
          logger?.warn(`⚠️ [Step 4] Failed to customize resume for ${job.title}`, { error });
          return {
            title: job.title,
            company: job.company,
            location: job.location,
            url: job.url,
            matchScore: job.matchScore,
            matchReason: job.matchReason,
          };
        }
      })
    );

    logger?.info(`✅ [Step 4] Customized ${jobsWithResumes.filter(j => j.customizedResume).length} resumes`);

    return { jobsWithResumes };
  },
});

const step5SaveToDatabase = createStep({
  id: "save-to-database-step",
  description: "Save matched jobs to database to prevent future duplicates",
  
  inputSchema: z.object({
    jobsWithResumes: z.array(z.object({
      title: z.string(),
      company: z.string(),
      location: z.string(),
      url: z.string(),
      matchScore: z.number(),
      matchReason: z.string(),
      customizedResume: z.string().optional(),
    })),
  }),
  
  outputSchema: z.object({
    jobsWithResumes: z.array(z.object({
      title: z.string(),
      company: z.string(),
      location: z.string(),
      url: z.string(),
      matchScore: z.number(),
      matchReason: z.string(),
      customizedResume: z.string().optional(),
    })),
    savedCount: z.number(),
  }),

  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('💾 [Step 5] Saving jobs to database');

    if (inputData.jobsWithResumes.length === 0) {
      logger?.info('ℹ️ [Step 5] No jobs to save');
      return { 
        jobsWithResumes: inputData.jobsWithResumes,
        savedCount: 0 
      };
    }

    let savedCount = 0;

    for (const job of inputData.jobsWithResumes) {
      const jobId = Buffer.from(job.url).toString('base64').substring(0, 50);

      try {
        await db.insert(jobs).values({
          jobId,
          title: job.title,
          company: job.company,
          location: job.location,
          description: job.matchReason,
          url: job.url,
          source: "Multi-source",
          matchScore: job.matchScore,
          metadata: {
            customizedResume: job.customizedResume,
          },
        });
        savedCount++;
      } catch (error) {
        logger?.warn(`⚠️ [Step 5] Failed to save job ${job.title}`, { error });
      }
    }

    logger?.info(`✅ [Step 5] Saved ${savedCount} jobs to database`);

    return { 
      jobsWithResumes: inputData.jobsWithResumes,
      savedCount 
    };
  },
});

const step6SendNotifications = createStep({
  id: "send-notifications-step",
  description: "Send email and Slack notifications for matched jobs",
  
  inputSchema: z.object({
    jobsWithResumes: z.array(z.object({
      title: z.string(),
      company: z.string(),
      location: z.string(),
      url: z.string(),
      matchScore: z.number(),
      matchReason: z.string(),
      customizedResume: z.string().optional(),
    })),
    savedCount: z.number(),
  }),
  
  outputSchema: z.object({
    emailSent: z.boolean(),
    slackSent: z.boolean(),
    summary: z.string(),
  }),

  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('📬 [Step 6] Sending notifications');

    if (inputData.jobsWithResumes.length === 0) {
      logger?.info('ℹ️ [Step 6] No jobs to notify about');
      return {
        emailSent: false,
        slackSent: false,
        summary: 'No new job matches found today.',
      };
    }

    let emailSent = false;
    let slackSent = false;

    // Send email notification
    try {
      const userEmail = process.env.USER_EMAIL;
      if (userEmail) {
        const emailResult = await sendEmailNotificationTool.execute({
          context: {
            recipientEmail: userEmail,
            jobs: inputData.jobsWithResumes,
          },
          runtimeContext,
          mastra,
        });
        emailSent = emailResult.success;
      } else {
        logger?.warn('⚠️ [Step 6] USER_EMAIL not configured, skipping email notification');
      }
    } catch (error) {
      logger?.error('❌ [Step 6] Failed to send email', { error });
    }

    // Send Slack notification
    try {
      const slackWebhook = process.env.SLACK_WEBHOOK_URL;
      if (slackWebhook) {
        const slackResult = await sendSlackNotificationTool.execute({
          context: {
            jobs: inputData.jobsWithResumes,
          },
          runtimeContext,
          mastra,
        });
        slackSent = slackResult.success;
      } else {
        logger?.warn('⚠️ [Step 6] SLACK_WEBHOOK_URL not configured, skipping Slack notification');
      }
    } catch (error) {
      logger?.error('❌ [Step 6] Failed to send Slack notification', { error });
    }

    const summary = `Found ${inputData.jobsWithResumes.length} new job matches. Email: ${emailSent ? '✅' : '❌'}, Slack: ${slackSent ? '✅' : '❌'}`;
    logger?.info(`✅ [Step 6] ${summary}`);

    return {
      emailSent,
      slackSent,
      summary,
    };
  },
});

export const jobSearchWorkflow = createWorkflow({
  id: "jobSearchWorkflow",
  description: "Daily automated job search that finds, matches, and notifies about new job opportunities",
  inputSchema: z.object({}),
  outputSchema: z.object({
    emailSent: z.boolean(),
    slackSent: z.boolean(),
    summary: z.string(),
  }),
})
  .then(step1SearchJobs)
  .then(step2FilterDuplicates)
  .then(step3MatchJobs)
  .then(step4CustomizeResumes)
  .then(step5SaveToDatabase)
  .then(step6SendNotifications)
  .commit();
