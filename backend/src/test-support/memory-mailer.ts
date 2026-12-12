import { Injectable } from '@nestjs/common';
import { type MailMessage, Mailer } from '../platform/mailer';

@Injectable()
export class MemoryMailer extends Mailer {
  readonly sent: MailMessage[] = [];
  send(message: MailMessage): Promise<void> {
    this.sent.push(message);
    return Promise.resolve();
  }
  clear(): void {
    this.sent.length = 0;
  }
}
