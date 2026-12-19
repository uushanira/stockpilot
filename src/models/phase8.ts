import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model, NonAttribute } from 'sequelize';
import { sequelize } from '../config/database';

export class Notification extends Model<InferAttributes<Notification>, InferCreationAttributes<Notification>> {
  declare id: CreationOptional<string>; declare userId: string; declare type: string; declare title: string; declare message: string;
  declare entityType: CreationOptional<string | null>; declare entityId: CreationOptional<string | null>; declare isRead: CreationOptional<boolean>;
  declare readAt: CreationOptional<Date | null>; declare createdAt: CreationOptional<Date>; declare updatedAt: CreationOptional<Date>;
}
Notification.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true }, userId: { type: DataTypes.UUID, allowNull: false, field: 'user_id' },
  type: { type: DataTypes.STRING(64), allowNull: false }, title: { type: DataTypes.STRING(200), allowNull: false }, message: { type: DataTypes.TEXT, allowNull: false },
  entityType: { type: DataTypes.STRING(64), allowNull: true, field: 'entity_type' }, entityId: { type: DataTypes.UUID, allowNull: true, field: 'entity_id' },
  isRead: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, field: 'is_read' }, readAt: { type: DataTypes.DATE, allowNull: true, field: 'read_at' },
  createdAt: { type: DataTypes.DATE, field: 'created_at' }, updatedAt: { type: DataTypes.DATE, field: 'updated_at' },
}, { sequelize, tableName: 'notifications', modelName: 'Notification', indexes: [{ fields: ['user_id', 'is_read', 'created_at'] }] });

export class NotificationPreference extends Model<InferAttributes<NotificationPreference>, InferCreationAttributes<NotificationPreference>> {
  declare id: CreationOptional<string>; declare userId: string; declare notificationType: string; declare emailEnabled: CreationOptional<boolean>; declare inAppEnabled: CreationOptional<boolean>; declare createdAt: CreationOptional<Date>; declare updatedAt: CreationOptional<Date>;
}
NotificationPreference.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true }, userId: { type: DataTypes.UUID, allowNull: false, field: 'user_id' },
  notificationType: { type: DataTypes.STRING(64), allowNull: false, field: 'notification_type' }, emailEnabled: { type: DataTypes.BOOLEAN, defaultValue: false, allowNull: false, field: 'email_enabled' },
  inAppEnabled: { type: DataTypes.BOOLEAN, defaultValue: true, allowNull: false, field: 'in_app_enabled' }, createdAt: { type: DataTypes.DATE, field: 'created_at' }, updatedAt: { type: DataTypes.DATE, field: 'updated_at' },
}, { sequelize, tableName: 'notification_preferences', modelName: 'NotificationPreference', indexes: [{ unique: true, fields: ['user_id', 'notification_type'] }] });

export class NotificationDelivery extends Model<InferAttributes<NotificationDelivery>, InferCreationAttributes<NotificationDelivery>> {
  declare id: CreationOptional<string>; declare notificationId: string; declare channel: 'IN_APP' | 'EMAIL'; declare recipient: string; declare status: 'PENDING' | 'SENT' | 'FAILED'; declare attempts: CreationOptional<number>; declare sentAt: CreationOptional<Date | null>; declare errorMessage: CreationOptional<string | null>; declare deduplicationKey: string; declare createdAt: CreationOptional<Date>; declare updatedAt: CreationOptional<Date>;
  declare notification?: NonAttribute<Notification>;
}
NotificationDelivery.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true }, notificationId: { type: DataTypes.UUID, allowNull: false, field: 'notification_id' },
  channel: { type: DataTypes.ENUM('IN_APP', 'EMAIL'), allowNull: false }, recipient: { type: DataTypes.STRING(254), allowNull: false },
  status: { type: DataTypes.ENUM('PENDING', 'SENT', 'FAILED'), allowNull: false, defaultValue: 'PENDING' }, attempts: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
  sentAt: { type: DataTypes.DATE, allowNull: true, field: 'sent_at' }, errorMessage: { type: DataTypes.TEXT, allowNull: true, field: 'error_message' }, deduplicationKey: { type: DataTypes.STRING(191), allowNull: false, field: 'deduplication_key' },
  createdAt: { type: DataTypes.DATE, field: 'created_at' }, updatedAt: { type: DataTypes.DATE, field: 'updated_at' },
}, { sequelize, tableName: 'notification_deliveries', modelName: 'NotificationDelivery', indexes: [{ unique: true, fields: ['deduplication_key', 'channel'] }] });

export class AuditLog extends Model<InferAttributes<AuditLog>, InferCreationAttributes<AuditLog>> {
  declare id: CreationOptional<string>; declare userId: CreationOptional<string | null>; declare action: string; declare entityType: string; declare entityId: string; declare previousValues: CreationOptional<Record<string, unknown> | null>; declare newValues: CreationOptional<Record<string, unknown> | null>; declare requestId: CreationOptional<string | null>; declare createdAt: CreationOptional<Date>;
}
AuditLog.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true }, userId: { type: DataTypes.UUID, allowNull: true, field: 'user_id' }, action: { type: DataTypes.STRING(100), allowNull: false },
  entityType: { type: DataTypes.STRING(64), allowNull: false, field: 'entity_type' }, entityId: { type: DataTypes.UUID, allowNull: false, field: 'entity_id' },
  previousValues: { type: DataTypes.JSON, allowNull: true, field: 'previous_values' }, newValues: { type: DataTypes.JSON, allowNull: true, field: 'new_values' }, requestId: { type: DataTypes.STRING(128), allowNull: true, field: 'request_id' }, createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
}, { sequelize, tableName: 'audit_logs', modelName: 'AuditLog', timestamps: false, hooks: { beforeUpdate: () => { throw new Error('Audit logs are immutable'); }, beforeDestroy: () => { throw new Error('Audit logs are immutable'); }, beforeBulkUpdate: () => { throw new Error('Audit logs are immutable'); }, beforeBulkDestroy: () => { throw new Error('Audit logs are immutable'); } } });

export class OutboxEvent extends Model<InferAttributes<OutboxEvent>, InferCreationAttributes<OutboxEvent>> {
  declare id: CreationOptional<string>; declare eventType: string; declare aggregateType: string; declare aggregateId: string; declare payload: Record<string, unknown>; declare status: CreationOptional<'PENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED'>; declare attempts: CreationOptional<number>; declare nextAttemptAt: CreationOptional<Date | null>; declare processedAt: CreationOptional<Date | null>; declare createdAt: CreationOptional<Date>; declare updatedAt: CreationOptional<Date>;
}
OutboxEvent.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true }, eventType: { type: DataTypes.STRING(100), allowNull: false, field: 'event_type' }, aggregateType: { type: DataTypes.STRING(64), allowNull: false, field: 'aggregate_type' }, aggregateId: { type: DataTypes.UUID, allowNull: false, field: 'aggregate_id' }, payload: { type: DataTypes.JSON, allowNull: false }, status: { type: DataTypes.ENUM('PENDING', 'PROCESSING', 'PROCESSED', 'FAILED'), allowNull: false, defaultValue: 'PENDING' }, attempts: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 }, nextAttemptAt: { type: DataTypes.DATE, allowNull: true, field: 'next_attempt_at' }, processedAt: { type: DataTypes.DATE, allowNull: true, field: 'processed_at' }, createdAt: { type: DataTypes.DATE, field: 'created_at' }, updatedAt: { type: DataTypes.DATE, field: 'updated_at' },
}, { sequelize, tableName: 'outbox_events', modelName: 'OutboxEvent', indexes: [{ fields: ['status', 'next_attempt_at', 'created_at'] }] });
