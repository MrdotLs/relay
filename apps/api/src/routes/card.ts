import type { FastifyPluginAsync } from "fastify";
import {and, eq, sql} from 'drizzle-orm';
import { moveCardSchema } from "@relay/shared";
import { db } from "../db/client.js";
import { boardColumns, cards } from "../db/schema.js";
import { authenticate } from "../auth/authenticate.js";
import { byCardId, requireRole } from "../auth/requireRole.js";
import { cardFields } from "./boards.js";



export const cardRoutes: FastifyPluginAsync = async (app) => {
    app.patch <{ Params: {id:string}}>(
        '/cards/:id/move',
        {preHandler: [authenticate, requireRole('member', byCardId)]},
        async(req, reply) => {
            const parsed = moveCardSchema.safeParse(req.body);
            if(!parsed.success) return reply.code(400).send({error: parsed.error.issues[0]?.message ?? 'Invalid input'});
            const {columnId, position} = parsed.data;
            const cardId = req.params.id;

            const [current] = await db.select({ boardId: cards.boardId}).from(cards).where(eq(cards.id, cardId));
            if(!current) return reply.code(404).send({error: 'Not Found'});

            const[column] = await db .select({ id:boardColumns.id})
            .from(boardColumns)
            .where(and(eq(boardColumns.id, columnId), eq(boardColumns.boardId, current.boardId)));
            if(!column) return reply.code(400).send({error: 'That column is not on this board'});

            const[card] = await db 
            .update(cards)
            .set({columnId, position, version:sql`${cards.version} + 1`, updatedAt: new Date()})
            .where(eq(cards.id, cardId))
            .returning(cardFields);

            return {card};

        },
    );
};