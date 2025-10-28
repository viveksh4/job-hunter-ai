import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { openai } from "@ai-sdk/openai";
import { generateText } from "ai";

export const customizeResumeTool = createTool({
  id: "customize-resume",
  description: "Uses AI to customize a resume for a specific job description, highlighting relevant skills and experience",
  
  inputSchema: z.object({
    resume: z.string().describe("Original resume text"),
    jobTitle: z.string().describe("Job title"),
    jobDescription: z.string().describe("Job description to tailor the resume for"),
  }),
  
  outputSchema: z.object({
    customizedResume: z.string().describe("Tailored resume text"),
  }),

  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('📝 [CustomizeResumeTool] Starting resume customization', { 
      jobTitle: context.jobTitle
    });

    try {
      const prompt = `You are an expert resume writer. Customize the following resume to better match this job opportunity.

Job Title: ${context.jobTitle}

Job Description:
${context.jobDescription.substring(0, 1000)}

Original Resume:
${context.resume}

Instructions:
1. Keep all factual information accurate - do NOT invent experience or skills
2. Reorganize and rephrase existing content to highlight relevant experience
3. Emphasize skills and achievements that match the job requirements
4. Use keywords from the job description where appropriate
5. Maintain professional tone and format
6. Keep the resume concise and impactful

Provide the customized resume as plain text.`;

      const result = await generateText({
        model: openai("gpt-4o"),
        prompt,
        maxTokens: 2000,
      });

      logger?.info('✅ [CustomizeResumeTool] Resume customization completed', {
        originalLength: context.resume.length,
        customizedLength: result.text.length
      });
      
      return { 
        customizedResume: result.text
      };
    } catch (error) {
      logger?.error('❌ [CustomizeResumeTool] Error during resume customization', { error });
      throw error;
    }
  },
});
