import type { FastifyPluginAsync } from "fastify";
import {and, eq} from 'drizzle-orm';
import { generateKeyBetween } from "fractional-indexing";
import { createCardSchema } from "@relay/shared";
import { db } from "../db/client.js";
import { boardColumns, boards, cards} from "../db/schema.js";
import { positionAsc, positionDesc } from "../db/position.js";
import { authenticate } from "../auth/authenticate.js";
import { byBoardId, requireRole } from "../auth/requireRole.js";



export const cardFields = {
    id: cards.id,
    columnId: cards.columnId,
    title: cards.title,
    description: cards.description,
    assigneeId: cards.assignedId,
    dueDate: cards.dueDate,
    position: cards.position,
    version: cards.version,
};

export const boardRoute: FastifyPluginAsync = async(app) => {
    app.get<{Params: {id: string}}>(
    '/boards/:id',
    {preHandler:[authenticate, requireRole('viewer', byBoardId)]},
    async(req) => {
        const boardId = req.params.id;
        const [[board], columns, boardCard] = await Promise.all([
            db.select({id: boards.id, name: boards.name, workspaceId: boards.workspaceId}).from(boards).where(eq(boards.id, boardId)),
            db.select({id: boardColumns.id, name: boardColumns.name, position: boardColumns.position})
            .from(boardColumns)
            .where(eq(boardColumns.boardId, boardId))
            .orderBy(positionAsc(boardColumns.position)),
        db.select(cardFields).from(cards).where(eq(cards.boardId, boardId)).orderBy(positionAsc(cards.position)),
        ]);
        return {board, role: req.membership!.role, columns, cards: boardCard};
    },

    );

    app.post<{Params: {id: string}}>(
        '/boards/:id/cards',
        {preHandler: [authenticate, requireRole('member', byBoardId)]},
        async(req, reply) => {
            const parsed = createCardSchema.safeParse(req.body);
            if (!parsed.success) return reply.code(400).send({error: parsed.error.issues[0]?.message ?? 'Invalid input'});
            const { columnId, title} = parsed.data;
            const boardId = req.params.id;

            const [column] = await db
            .select({id: boardColumns.id})
            .from(boardColumns)
            .where(and(eq(boardColumns.id, columnId), eq(boardColumns.boardId, boardId)));
            if(!column) return reply.code(400).send({error: `that column is not on this board`});

            const[last] = await db
            .select({position: cardFields.position})
            .from(cards).where(eq(cards.columnId, columnId))
            .orderBy(positionDesc(cards.position))
            .limit(1);

            const [card] = await db
            .insert(cards)
            .values({boardId, columnId, title, position: generateKeyBetween(last?.position ?? null, null)})
            .returning(cardFields);

            return reply.code(201).send({card});

        },

    );
};