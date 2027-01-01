import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { notificationTone } from '../../../core/logic/notifications';
import { fmtInstant } from '../../../core/logic/format';
import { AppNotification } from '../../../models/app.interface';

@Component({
  selector: 'app-notification',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './notification.component.html',
  styleUrls: ['./notification.component.css'],
})
export class NotificationComponent {
  @Input({ required: true }) notification!: AppNotification;
  @Output() open = new EventEmitter<AppNotification>();
  @Output() remove = new EventEmitter<string>();

  get tone(): string {
    return 'tone-' + notificationTone(this.notification.type);
  }
  get when(): string {
    return fmtInstant(this.notification.created_at);
  }

  onRemove(ev: Event): void {
    ev.stopPropagation();
    this.remove.emit(this.notification.id);
  }
}
