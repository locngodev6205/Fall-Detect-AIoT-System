-- Native Android/iOS recordings use the MPEG-4 audio container (M4A).
-- Preserve all existing media types and add the type already accepted by the API.
BEGIN;
ALTER TABLE annha.media_assets DROP CONSTRAINT IF EXISTS media_assets_mime_type_check;
ALTER TABLE annha.media_assets ADD CONSTRAINT media_assets_mime_type_check
 CHECK (mime_type IN ('image/jpeg','image/png','video/mp4','video/webm',
                     'audio/webm','audio/mpeg','audio/wav','audio/ogg','audio/mp4'));
COMMIT;
