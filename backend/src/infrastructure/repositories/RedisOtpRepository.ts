import type { IOtpRepository } from "../../domain/interface/IOtpRepository.ts";
import type { OtpPurpose } from "../../domain/enums/OtpPurpose.ts";
import ApiError from "../../shared/utils/apiError.ts";
import { HttpStatusCode } from "../../shared/enums/HttpStatusCode.ts";
import redisClient from "../config/redis.ts";

export class RedisOtpRepository implements IOtpRepository {
    private _getKey(email: string, purpose: OtpPurpose): string {
        return `otp:${purpose}:${email}`;
    }

    private _assertRedisReady(): void {
        if (!redisClient.isReady) {
            throw new ApiError(
                HttpStatusCode.SERVICE_UNAVAILABLE,
                "Verification service is temporarily unavailable because Redis is disconnected. Please try again later."
            );
        }
    }

    async saveOtp(email: string, otp: string, purpose: OtpPurpose): Promise<void> {
        this._assertRedisReady();
        await redisClient.set(this._getKey(email, purpose), otp, { EX: 300 });
    }

    async getOtp(email: string, purpose: OtpPurpose): Promise<string | null> {
        this._assertRedisReady();
        return await redisClient.get(this._getKey(email, purpose));
    }

    async deleteOtp(email: string, purpose: OtpPurpose): Promise<void> {
        this._assertRedisReady();
        await redisClient.del(this._getKey(email, purpose));
    }
}
