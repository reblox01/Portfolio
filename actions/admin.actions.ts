'use server';

import prisma from "@/db";
import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createAndEditAdminSchema, CreateAndEditAdminType, AdminType } from '@/lib/types/admin-types';
import { apiRateLimit, getClientIp } from '@/lib/rate-limit';
import { headers } from 'next/headers';
// Removed top-level sanitization import

async function authenticateAndRedirect(): Promise<string> {
    const { userId } = await auth();
    if (!userId) redirect('/');

    // Rate Limiting Check
    const ip = getClientIp(await headers());
    const { success } = await apiRateLimit.limit(ip);
    if (!success) {
        throw new Error("Rate limit exceeded. Please try again later.");
    }

    return userId;
}

export async function createAdminAction(values: CreateAndEditAdminType): Promise<AdminType | null> {
    const adminUserId = await authenticateAndRedirect();

    try {
        const { sanitizeObject } = await import('@/lib/sanitizer');
        const validated = createAndEditAdminSchema.parse(values);
        const sanitized = await sanitizeObject(validated);

        const checkAdminExists: AdminType[] = await prisma.admin.findMany({
            where: {
                adminUserId
            }
        });

        if (checkAdminExists.length > 0) {
            throw new Error("Cannot add more than one admin");
        }

        const admin: AdminType = await prisma.admin.create({
            data: {
                ...sanitized,
                adminUserId,
                resumeUrl: sanitized.resumeUrl || ''
            }
        });
        revalidatePath('/dashboard/manage-admin');
        revalidatePath('/about');
        revalidatePath('/');
        return admin;

    } catch (error) {
        console.log(error);
        return null;
    }
}

export async function getAdminDetail(): Promise<AdminType | null> {
    try {
        const admin: AdminType[] = await prisma.admin.findMany({});
        return admin[0];
    } catch (error) {
        console.log(error);
        return null;
    }
}

export async function deleteAdmin(id: string): Promise<AdminType | null> {
    await authenticateAndRedirect();

    try {
        const admin: AdminType = await prisma.admin.delete({
            where: {
                id,
            },
        });
        revalidatePath('/dashboard/manage-admin');
        revalidatePath('/about');
        revalidatePath('/');
        return admin;
    } catch (error) {
        console.error("Error deleting admin:", error);
        return null;
    }
}

export async function updateAdminAction(values: Partial<AdminType>): Promise<AdminType | null> {
    const userId = await authenticateAndRedirect();

    try {
        const { sanitizeObject } = await import('@/lib/sanitizer');
        const sanitized = await sanitizeObject(values);

        // Find the existing admin to get its ID. There should only be one admin in the DB.
        const existingAdmin = await prisma.admin.findFirst();

        if (!existingAdmin) {
            throw new Error("Admin not found.");
        }

        const { skills, ...otherValues } = sanitized as any;
        console.log("Sanitization complete, updating admin record...", existingAdmin.id);

        const admin: AdminType = await prisma.admin.update({
            where: {
                id: existingAdmin.id,
            },
            data: {
                ...otherValues,
                ...(skills && { skills: skills as any }),
                // Ensure resumeUrl is handled consistently if it's part of the update
                ...(sanitized.resumeUrl !== undefined && { resumeUrl: sanitized.resumeUrl || '' })
            },
        });

        console.log("Admin updated successfully!");
        revalidatePath('/dashboard/manage-admin');
        revalidatePath('/about');
        revalidatePath('/');
        return admin;
    } catch (error: any) {
        console.error("Update Admin Error:", error);
        return { error: error instanceof Error ? error.message : "Unknown server error" } as any;
    }
}