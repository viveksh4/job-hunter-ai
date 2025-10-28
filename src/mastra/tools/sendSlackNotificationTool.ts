import { createTool } from "@mastra/core/tools";
import { z } from "zod";

export const sendSlackNotificationTool = createTool({
  id: "send-slack-notification",
  description: "Sends job notifications to Slack via webhook",
  
  inputSchema: z.object({
    jobs: z.array(z.object({
      title: z.string(),
      company: z.string(),
      location: z.string(),
      url: z.string(),
      matchScore: z.number(),
      matchReason: z.string(),
    })).describe("Top matched jobs to notify about"),
  }),
  
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),

  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('💬 [SendSlackTool] Sending Slack notification', { 
      jobCount: context.jobs.length
    });

    try {
      const webhookUrl = process.env.SLACK_WEBHOOK_URL;
      
      if (!webhookUrl) {
        logger?.error('❌ [SendSlackTool] Slack webhook URL not configured');
        return {
          success: false,
          message: 'Slack webhook URL not configured'
        };
      }

      // Format jobs into a nice Slack message
      const jobBlocks = context.jobs.slice(0, 5).map((job, idx) => ({
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*${idx + 1}. ${job.title}* at ${job.company}\n📍 ${job.location} | 🎯 Match Score: ${job.matchScore}/100\n_${job.matchReason}_\n<${job.url}|View Job>`
        }
      }));

      const message = {
        blocks: [
          {
            type: "header",
            text: {
              type: "plain_text",
              text: `🎯 ${context.jobs.length} New Job Matches Found!`,
              emoji: true
            }
          },
          {
            type: "divider"
          },
          ...jobBlocks,
          {
            type: "divider"
          },
          {
            type: "context",
            elements: [
              {
                type: "mrkdwn",
                text: `📊 Showing top ${Math.min(5, context.jobs.length)} jobs sorted by match score`
              }
            ]
          }
        ]
      };

      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(message),
      });

      if (!response.ok) {
        throw new Error(`Slack webhook failed: ${response.statusText}`);
      }

      logger?.info('✅ [SendSlackTool] Slack notification sent successfully');
      
      return { 
        success: true,
        message: `Sent notification for ${context.jobs.length} jobs`
      };
    } catch (error) {
      logger?.error('❌ [SendSlackTool] Error sending Slack notification', { error });
      return {
        success: false,
        message: `Error: ${error instanceof Error ? error.message : 'Unknown error'}`
      };
    }
  },
});
