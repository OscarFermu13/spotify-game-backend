-- Modo "pistas": duración de los fragmentos configurable por partida
ALTER TABLE "GameSession" ADD COLUMN "clipShortSec" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN "clipLongSec" INTEGER NOT NULL DEFAULT 10;
