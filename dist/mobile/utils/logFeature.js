"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.logFeature = void 0;
const db_1 = __importDefault(require("../config/db"));
const logFeature = async (userId, feature, action) => {
    try {
        await db_1.default.query('INSERT INTO mobile_feature_logs (user_id, feature, action) VALUES ($1, $2, $3)', [userId ? String(userId) : null, feature, action]);
    }
    catch (e) {
        console.error('[logFeature]', e);
    }
};
exports.logFeature = logFeature;
