// src/app/api/webhooks/resend/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { forwardReceivedEmail } from '@/lib/email/send';

const resend = new Resend(process.env.RESEND_API_KEY);

export async function POST(req: NextRequest) {
	try {
		const payload = await req.text(); // important: raw body

		const webhookSecret = process.env.RESEND_WEBHOOK_SECRET;
		if (!webhookSecret) {
			return NextResponse.json(
				{ error: 'RESEND_WEBHOOK_SECRET is not configured' },
				{ status: 500 },
			);
		}

		// Correct method
		const event = resend.webhooks.verify({
			payload,
			headers: {
				id: req.headers.get('svix-id') ?? '',
				timestamp: req.headers.get('svix-timestamp') ?? '',
				signature: req.headers.get('svix-signature') ?? '',
			},
			webhookSecret,
		});

		// Handle incoming emails
		if (event.type === 'email.received') {
			const clientEmail = process.env.CLIENT_FORWARD_EMAIL;
			if (!clientEmail) {
				throw new Error('CLIENT_FORWARD_EMAIL is not configured');
			}

			await forwardReceivedEmail({
				emailId: event.data.email_id,
				forwardTo: clientEmail,
			});
		}

		return NextResponse.json({ received: true }, { status: 200 });
	} catch (error) {
		console.error('Resend webhook error:', error);
		return NextResponse.json(
			{ error: 'Webhook verification or processing failed' },
			{ status: 400 },
		);
	}
}
