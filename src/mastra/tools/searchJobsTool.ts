import { createTool } from "@mastra/core/tools";
import { z } from "zod";

export const searchJobsTool = createTool({
  id: "search-jobs",
  description: "Searches for job listings across multiple job boards based on job title and location preferences. Returns simulated job data for demonstration purposes.",
  
  inputSchema: z.object({
    jobTitle: z.string().describe("The job title or role to search for"),
    location: z.string().describe("The preferred job location(s)"),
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
  }),

  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔍 [SearchJobsTool] Starting job search', { 
      jobTitle: context.jobTitle, 
      location: context.location 
    });

    try {
      // For this demo implementation, we'll create mock job listings
      // In a production environment, you would integrate with actual job board APIs
      // or use web scraping libraries with proper rate limiting and error handling
      
      const mockCompanies = [
        "TechCorp Inc", "InnovateSoft", "DataDynamics", "CloudScale Systems",
        "AI Solutions Ltd", "WebWorks", "CodeCraft", "Digital Ventures",
        "StartupHub", "Enterprise Solutions"
      ];
      
      const mockSources = ["LinkedIn", "Indeed", "Glassdoor", "AngelList", "Remotive"];
      
      const jobs: Array<{
        title: string;
        company: string;
        location: string;
        description: string;
        url: string;
        source: string;
      }> = [];

      logger?.info('🌐 [SearchJobsTool] Generating job listings');

      // Generate 15-20 mock jobs
      const numJobs = Math.floor(Math.random() * 6) + 15;
      
      for (let i = 0; i < numJobs; i++) {
        const company = mockCompanies[Math.floor(Math.random() * mockCompanies.length)];
        const source = mockSources[Math.floor(Math.random() * mockSources.length)];
        
        jobs.push({
          title: `${context.jobTitle} - ${["Senior", "Mid-Level", "Junior", "Lead", "Principal"][Math.floor(Math.random() * 5)]}`,
          company,
          location: context.location.split(",")[Math.floor(Math.random() * context.location.split(",").length)].trim(),
          description: `Exciting opportunity for a ${context.jobTitle} at ${company}. We are looking for someone with strong technical skills and experience in modern development practices. This role offers competitive compensation, remote work options, and excellent growth opportunities. Responsibilities include developing scalable applications, collaborating with cross-functional teams, and contributing to architectural decisions.`,
          url: `https://${source.toLowerCase()}.com/jobs/${company.toLowerCase().replace(/\s+/g, "-")}-${i}`,
          source,
        });
      }

      logger?.info(`✅ [SearchJobsTool] Search completed, found ${jobs.length} jobs`);
      logger?.info(`📋 [SearchJobsTool] Note: This is demonstration data. In production, integrate with actual job board APIs or web scraping.`);
      
      return { jobs };
    } catch (error) {
      logger?.error('❌ [SearchJobsTool] Error during job search', { error });
      throw error;
    }
  },
});
