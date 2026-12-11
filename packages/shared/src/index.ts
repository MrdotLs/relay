
import { z } from 'zod';

export const signupSchema = z.object({
    email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
    name: z.string().trim().min(1, 'Enter your name').max(100),
    password: z.string().min(8, 'Password must be 8 characters long').max(200),
});

export const loginSchema = z.object({
    email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
    password: z.string().min(1, 'Enter your password'),
});

export const createWorkspaceSchema = z.object ({
    name: z.string().trim().min(1, 'Enter workspace name').max(100, 'Name is too Long'),
});

export const createBoardSchema = z.object({
    name: z.string().trim().min(1, 'Enter board name').max(100, 'Name is too long'),
});

export const createCardSchema = z.object({
    columnId: z.uuid(),
    title : z.string().trim().min(1, 'Enter a card title').max(200, 'Title is too long'),
});

export const moveCardSchema = z.object({
    columnId: z.uuid(),
    position: z.string().max(100).regex(/^[A-Za-z][0-9A-Za-z]*$/, 'Invalid position'),
});





export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type CreateBoardInput = z.infer<typeof createBoardSchema>;

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

export type CreateCardInput = z.infer<typeof createCardSchema>;
export type MoveCardInput = z.infer<typeof moveCardSchema>;