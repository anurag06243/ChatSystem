-- CreateEnum
CREATE TYPE "MemberRole" AS ENUM ('ADMIN', 'MEMBER');

-- AlterTable
ALTER TABLE "chat_members" ADD COLUMN     "role" "MemberRole" NOT NULL DEFAULT 'MEMBER';
