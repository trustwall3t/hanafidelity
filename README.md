This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev 
# or 
yarn dev   
# or  
pnpm dev
# or 
bun dev 
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Admin email inbox

The admin dashboard inbox stores inbound Resend emails and lets authenticated admins reply from each conversation. It syncs directly through the Resend API when an admin opens the inbox, and can be manually refreshed; a webhook is optional.

1. Configure a Resend receiving domain and set `RESEND_API_KEY` and a verified `EMAIL_FROM` address in the deployment environment.
2. Apply the new support inbox models from `prisma/schema.prisma` to the intended database using the project's guarded database schema deployment process (`npm run db:push`).

Inbox sync checks the 100 most recent received emails and fetches their contents from Resend, deduplicating by Resend email ID. Replies are sent through the configured Resend sender and include reply headers for email-client threading. The optional `email.received` webhook at `/api/webhooks/resend` can also import messages if configured.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
# zenith
# zenith
# hanafidelity
# hanafidelity
# hanafidelity
