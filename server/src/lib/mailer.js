import nodemailer from 'nodemailer';

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment setting: ${name}`);
  return value;
}

export async function sendLoginCode(toEmail, code) {
  const transporter = nodemailer.createTransport({
    host: requiredEnv('SMTP_HOST'),
    port: Number(requiredEnv('SMTP_PORT')),
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: requiredEnv('SMTP_USER'),
      pass: requiredEnv('SMTP_PASS'),
    },
  });

  return transporter.sendMail({
    from: `"Asset Register Support" <${requiredEnv('SMTP_FROM')}>`,
    to: toEmail,
    subject: 'Your Asset Register sign-in code',
    text: `Your sign-in code is ${code}. It expires in 5 minutes. Do not share it with anyone.`,
  });
}