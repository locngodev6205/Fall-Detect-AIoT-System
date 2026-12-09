-- Reading stops notifications for that recipient without changing the shared event.
BEGIN;

CREATE OR REPLACE FUNCTION annha_private.can_dispatch_notification(delivery uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS (
  SELECT 1 FROM annha.notification_deliveries d
  JOIN annha.notification_channels c ON c.id=d.channel_id AND c.home_id=d.home_id
  JOIN annha.events e ON e.id=d.event_id AND e.home_id=d.home_id
  JOIN annha.homes h ON h.id=d.home_id AND h.archived_at IS NULL
  JOIN annha_private.users u ON u.id=c.recipient_user_id
  JOIN annha_private.home_memberships m ON m.home_id=d.home_id AND m.user_id=u.id
  LEFT JOIN annha_private.camera_grants g ON g.home_id=d.home_id AND g.camera_id=d.camera_id AND g.user_id=u.id
  WHERE d.id=delivery AND d.home_id=annha_private.context_id('app.home_id')
   AND d.status IN ('pending','sending')
   AND c.enabled AND c.revoked_at IS NULL AND c.suppressed_at IS NULL
   AND m.revoked_at IS NULL AND u.disabled_at IS NULL AND u.deleted_at IS NULL
   AND m.role IN ('owner','caregiver')
   AND (m.role='owner' OR g.can_view)
   AND (c.camera_scope_all OR EXISTS (
      SELECT 1 FROM annha.notification_channel_cameras s
      WHERE s.home_id=d.home_id AND s.channel_id=c.id AND s.camera_id=d.camera_id
   ))
   AND e.status IN ('OPEN','ACKNOWLEDGED') AND e.kind=ANY(c.event_kinds)
   AND NOT EXISTS (SELECT 1 FROM annha.event_reads er
     WHERE er.event_id=e.id AND er.user_id=c.recipient_user_id)
   AND CASE e.severity WHEN 'critical' THEN 3 WHEN 'warning' THEN 2 ELSE 1 END >=
       CASE c.minimum_severity WHEN 'critical' THEN 3 WHEN 'warning' THEN 2 ELSE 1 END
   AND (c.kind='telegram' OR (u.email_verified_at IS NOT NULL AND d.email_version=c.email_version AND c.email_version=u.email_version))
 )
$$;

CREATE OR REPLACE FUNCTION annha_private.can_schedule_notification_reminder(delivery uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS (
  SELECT 1 FROM annha.notification_deliveries d
  JOIN annha.notification_channels c ON c.id=d.channel_id AND c.home_id=d.home_id
  JOIN annha.events e ON e.id=d.event_id AND e.home_id=d.home_id
  JOIN annha.homes h ON h.id=d.home_id AND h.archived_at IS NULL
  JOIN annha_private.users u ON u.id=c.recipient_user_id
  JOIN annha_private.home_memberships m ON m.home_id=d.home_id AND m.user_id=u.id
  LEFT JOIN annha_private.camera_grants g ON g.home_id=d.home_id AND g.camera_id=d.camera_id AND g.user_id=u.id
  WHERE d.id=delivery AND d.home_id=annha_private.context_id('app.home_id')
   AND d.status IN ('accepted','unknown') AND d.dispatch_kind IN ('initial','reminder')
   AND c.enabled AND c.revoked_at IS NULL AND c.suppressed_at IS NULL
   AND m.revoked_at IS NULL AND u.disabled_at IS NULL AND u.deleted_at IS NULL
   AND m.role IN ('owner','caregiver') AND (m.role='owner' OR g.can_view)
   AND (c.camera_scope_all OR EXISTS (SELECT 1 FROM annha.notification_channel_cameras s
     WHERE s.home_id=d.home_id AND s.channel_id=c.id AND s.camera_id=d.camera_id))
   AND e.status IN ('OPEN','ACKNOWLEDGED') AND e.kind=ANY(c.event_kinds)
   AND NOT EXISTS (SELECT 1 FROM annha.event_reads er
     WHERE er.event_id=e.id AND er.user_id=c.recipient_user_id)
   AND CASE e.severity WHEN 'critical' THEN 3 WHEN 'warning' THEN 2 ELSE 1 END >=
       CASE c.minimum_severity WHEN 'critical' THEN 3 WHEN 'warning' THEN 2 ELSE 1 END
   AND (c.kind='telegram' OR (u.email_verified_at IS NOT NULL AND d.email_version=c.email_version AND c.email_version=u.email_version))
 )
$$;

REVOKE EXECUTE ON FUNCTION annha_private.can_dispatch_notification(uuid),
 annha_private.can_schedule_notification_reminder(uuid) FROM PUBLIC,annha_app,annha_auth,annha_device;
GRANT EXECUTE ON FUNCTION annha_private.can_dispatch_notification(uuid),
 annha_private.can_schedule_notification_reminder(uuid) TO annha_worker;

COMMIT;
