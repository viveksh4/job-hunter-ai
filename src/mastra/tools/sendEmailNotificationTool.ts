// Using Replit Mail blueprint integration - see blueprint:replitmail
import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { sendEmail, type SmtpMessage } from "../../utils/replitmail";

export const sendEmailNotificationTool = createTool({
  id: "send-email-notification",
  description: "Sends job match notifications via email with customized resumes attached",
  
  inputSchema: z.object({
    recipientEmail: z.string().email().describe("Recipient email address"),
    jobs: z.array(z.object({
      title: z.string(),
      company: z.string(),
      location: z.string(),
      url: z.string(),
      matchScore: z.number(),
      matchReason: z.string(),
      customizedResume: z.string().optional(),
    })).describe("Top matched jobs to notify about"),
  }),
  
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    messageId: z.string().optional(),
  }),

  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('📧 [SendEmailTool] Sending email notification', { 
      recipient: context.recipientEmail,
      jobCount: context.jobs.length
    });

    try {
      // Create HTML email content
      const jobsHtml = context.jobs.slice(0, 10).map((job, idx) => `
        <div style="margin-bottom: 20px; padding: 15px; border: 1px solid #e0e0e0; border-radius: 5px;">
          <h3 style="margin: 0 0 10px 0; color: #2c3e50;">${idx + 1}. ${job.title}</h3>
          <p style="margin: 5px 0;"><strong>Company:</strong> ${job.company}</p>
          <p style="margin: 5px 0;"><strong>Location:</strong> ${job.location}</p>
          <p style="margin: 5px 0;"><strong>Match Score:</strong> ${job.matchScore}/100</p>
          <p style="margin: 5px 0; font-style: italic; color: #555;">${job.matchReason}</p>
          <p style="margin: 10px 0 0 0;">
            <a href="${job.url}" style="background-color: #3498db; color: white; padding: 8px 15px; text-decoration: none; border-radius: 4px; display: inline-block;">View Job</a>
          </p>
        </div>
      `).join('');

      const htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background-color: #f8f9fa; padding: 20px; border-radius: 10px; margin-bottom: 20px;">
            <h1 style="color: #2c3e50; margin: 0;">🎯 Your Daily Job Matches</h1>
            <p style="color: #555; margin: 10px 0 0 0;">Found ${context.jobs.length} new job opportunities that match your profile!</p>
          </div>
          
          <div>
            ${jobsHtml}
          </div>
          
          <div style="margin-top: 30px; padding: 15px; background-color: #ecf0f1; border-radius: 5px; text-align: center;">
            <p style="margin: 0; color: #555; font-size: 14px;">
              This is an automated notification from your AI Job Search Assistant
            </p>
          </div>
        </body>
        </html>
      `;

      // Create plain text version
      const textContent = `Your Daily Job Matches

Found ${context.jobs.length} new job opportunities that match your profile!

${context.jobs.slice(0, 10).map((job, idx) => `
${idx + 1}. ${job.title} at ${job.company}
   Location: ${job.location}
   Match Score: ${job.matchScore}/100
   ${job.matchReason}
   Apply: ${job.url}
`).join('\n')}

---
This is an automated notification from your AI Job Search Assistant`;

      // Prepare attachments for top jobs with customized resumes
      const attachments: Array<{
        filename: string;
        content: string;
        contentType: string;
        encoding: "base64" | "7bit" | "quoted-printable" | "binary";
      }> = [];

      context.jobs.slice(0, 3).forEach((job, idx) => {
        if (job.customizedResume) {
          const resumeContent = Buffer.from(job.customizedResume).toString('base64');
          attachments.push({
            filename: `resume_${job.company.replace(/\s+/g, '_')}.txt`,
            content: resumeContent,
            contentType: 'text/plain',
            encoding: 'base64'
          });
        }
      });

      const emailMessage: SmtpMessage = {
        to: context.recipientEmail,
        subject: `🎯 ${context.jobs.length} New Job Matches - ${new Date().toLocaleDateString()}`,
        html: htmlContent,
        text: textContent,
      };

      if (attachments.length > 0) {
        emailMessage.attachments = attachments;
      }

      const result = await sendEmail(emailMessage);

      logger?.info('✅ [SendEmailTool] Email sent successfully', {
        messageId: result.messageId,
        accepted: result.accepted,
        attachmentCount: attachments.length
      });
      
      return { 
        success: true,
        message: `Email sent to ${context.recipientEmail} with ${context.jobs.length} job matches`,
        messageId: result.messageId
      };
    } catch (error) {
      logger?.error('❌ [SendEmailTool] Error sending email', { error });
      return {
        success: false,
        message: `Error: ${error instanceof Error ? error.message : 'Unknown error'}`
      };
    }
  },
});
