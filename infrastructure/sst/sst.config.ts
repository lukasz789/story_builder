// https://sst.dev/docs/reference/config/

// Include the types from .sst/platform/config.d.ts during TypeScript compilation.
/// <reference path="./.sst/platform/config.d.ts" />

export default $config({
  app() {
    const awsRegion = process.env.AWS_REGION?.trim();
    if (!awsRegion) {
      throw new Error('Set AWS_REGION before running SST.');
    }

    return {
      name: 'storyverse-web',
      home: 'aws',
      providers: {
        aws: {
          region: awsRegion,
          defaultTags: {
            tags: { Project: 'storyverse' },
          },
        },
      },
    };
  },
  async run() {
    // Define AWS hosting for the Next.js frontend using CloudFront, S3, and Lambda.
    const web = new sst.aws.Nextjs('Web', {
      path: '../../apps/web',
      // Use the local OpenNext CLI version pinned in apps/web/package.json.
      buildCommand: 'pnpm exec open-next build',
      environment: {
        API_URL: process.env.API_URL ?? '',
      },
    });

    return { FrontendUrl: web.url };
  },
});
