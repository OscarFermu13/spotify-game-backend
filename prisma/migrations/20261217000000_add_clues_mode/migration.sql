-- Modo "pistas": fragmentos, línea de la letra y título dicho con otras palabras
ALTER TABLE "GameSession" ADD COLUMN "mode" TEXT NOT NULL DEFAULT 'classic';

ALTER TABLE "SessionTrack" ADD COLUMN "lyricLine" TEXT,
ADD COLUMN "clipStartMs" INTEGER,
ADD COLUMN "titleHint" TEXT;
