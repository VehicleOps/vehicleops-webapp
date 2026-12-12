import { Inject, Injectable } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { CONFIG, type AppConfig } from './config';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export abstract class Mailer {
  abstract send(message: MailMessage): Promise<void>;
}

// SMTP lấy từ SMTP_URL ở P1; chuyển sang integration_setting (HT-08) ở WI-36.
@Injectable()
export class SmtpMailer extends Mailer {
  constructor(@Inject(CONFIG) private readonly config: AppConfig) {
    super();
  }

  async send(message: MailMessage): Promise<void> {
    if (!this.config.smtpUrl) throw new Error('SMTP_URL chưa được cấu hình, không gửi được email');
    await createTransport(this.config.smtpUrl).sendMail({ from: 'VehicleOps <noreply@vehicleops.local>', ...message });
  }
}
