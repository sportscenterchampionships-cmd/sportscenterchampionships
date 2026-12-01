import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { NotificationComponent } from '../components/notification/notification.component';
import { BackButtonComponent } from '../../components/back-button/back-button.component';
import { Notification } from '../../models/app.interface';

@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [CommonModule, NotificationComponent, BackButtonComponent],
  templateUrl: './notifications.component.html',
  styleUrls: ['./notifications.component.css'],
})
export class NotificationsComponent {
  @Input() notifications: Notification[] = [
    {
      id: 1,
      title: 'Partido programado',
      description: 'Tienes un partido el 28 de enero a las 19:00',
      createdAt: new Date().toISOString(),
      type: 'info',
    },
    {
      id: 2,
      title: 'Nuevo mensaje',
      description: 'Tu capitán ha actualizado la alineación',
      createdAt: new Date(Date.now() - 3600_000).toISOString(),
      type: 'success',
    },
    {
      id: 3,
      title: 'Resultado pendiente',
      description: 'Recuerda reportar el resultado del último partido',
      createdAt: new Date(Date.now() - 86_400_000).toISOString(),
      type: 'warning',
    },
  ];

  @Output() notificationDeleted = new EventEmitter<number>();
  @Output() notificationsCleared = new EventEmitter<void>();

  onDelete(id: number): void {
    this.notifications = this.notifications.filter((n) => n.id !== id);
    this.notificationDeleted.emit(id);
  }

  clearAll(): void {
    this.notifications = [];
    this.notificationsCleared.emit();
  }

  trackById = (_: number, item: Notification): number => item.id;
}
