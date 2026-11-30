'use server';

import prisma from "@/db";
import { ExperienceType, createAndEditExperienceSchema, CreateAndEditExperienceType } from "@/lib/types/experience-types";

import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { validateObjectId, validateObjectIds } from '@/lib/validation';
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


export type SaveResult<T> =
    | { ok: true; data: T }
    | { ok: false; error: string };

function toErrorMessage(error: unknown): string {
    if (error instanceof Error) {
        const issues = (error as any).issues as { message?: string }[] | undefined;
        if (issues?.length) return issues.map((i) => i.message || "Invalid value").join(" ");
        return error.message || "Could not save. Please try again.";
    }
    return "Could not save. Please try again.";
}

export async function createExperienceAction(values: CreateAndEditExperienceType): Promise<SaveResult<ExperienceType>> {
    await authenticateAndRedirect();

    try {
        const { sanitizeObject } = await import('@/lib/sanitizer');
        const validated = createAndEditExperienceSchema.parse(values);
        const sanitized = await sanitizeObject(validated);

        // New rows get a real displayOrder (max + 1) instead of NULL, so
        // they do not sink to the bottom of a custom-ordered list.
        const raw = await prisma.$transaction(async (tx) => {
            const agg = await tx.experience.aggregate({ _max: { displayOrder: true } });
            return tx.experience.create({
                data: {
                    ...sanitized,
                    displayOrder: (agg._max.displayOrder ?? -1) + 1,
                }
            });
        });

        const exp: ExperienceType = normalizeExperienceRow(raw);
        revalidatePath('/dashboard/manage-experience');
        return { ok: true, data: exp };
    } catch (error) {
        console.error("Error creating experience:", error);
        return { ok: false, error: toErrorMessage(error) };
    }
}


import { getSortSettingsAction } from "./sortSettings.actions";

export async function getAllExperienceAction(publishedOnly: boolean = false): Promise<{
    experience: ExperienceType[];
    sortType: string;
}> {
    try {
        const whereClause = publishedOnly ? { isPublished: true } : {};

        // Fetch sort settings
        const settings = await getSortSettingsAction();
        const sortType = settings.experienceSortType || 'newest';

        let orderBy: any = { startDate: 'desc' }; // Default

        if (sortType === 'newest') {
            orderBy = { startDate: 'desc' };
        } else if (sortType === 'oldest') {
            orderBy = { startDate: 'asc' };
        } else if (sortType === 'custom') {
            orderBy = [
                { displayOrder: { sort: 'asc', nulls: 'last' } },
                { startDate: 'desc' }
            ];
        }

        const rows = await prisma.experience.findMany({
            where: whereClause,
            orderBy: orderBy
        })
        const experience: ExperienceType[] = rows.map(normalizeExperienceRow)
        return { experience, sortType };
    } catch (error) {
        console.log(error);
        return { experience: [], sortType: 'newest' };
    }
}

export async function reorderExperienceAction(items: { id: string; displayOrder: number }[]): Promise<boolean> {
    await authenticateAndRedirect();

    try {
        // One transaction for the whole drop: every displayOrder update plus
        // flipping the sort setting to custom. Previously the page made a
        // second server-action call (updateSortSettingsAction) after this
        // one, which revalidated 11 paths and made each drop slow.
        await prisma.$transaction(async (tx) => {
            for (const item of items) {
                await tx.experience.update({
                    where: { id: item.id },
                    data: { displayOrder: item.displayOrder }
                });
            }
            const existing = await tx.sortSettings.findFirst();
            if (existing) {
                await tx.sortSettings.update({
                    where: { id: existing.id },
                    data: { experienceSortType: 'custom' },
                });
            } else {
                await tx.sortSettings.create({
                    data: {
                        projectSortType: "newest",
                        certificationSortType: "newest",
                        experienceSortType: "custom",
                        educationSortType: "newest",
                        techstackSortType: "newest",
                    },
                });
            }
        });

        revalidatePath('/dashboard/manage-experience');
        revalidatePath('/experience');
        return true;
    } catch (error) {
        console.error("Error reordering experience:", error instanceof Error ? error.message : "Unknown error");
        return false;
    }
}


export async function deleteExperienceAction(id: string): Promise<ExperienceType | null> {
    await authenticateAndRedirect();

    try {
        validateObjectId(id);
        const raw = await prisma.experience.delete({
            where: {
                id,
            },
        });
        revalidatePath('/dashboard/manage-experience');
        revalidatePath('/experience');
        return normalizeExperienceRow(raw);
    } catch (error) {
        console.error("Error deleting experience:", error instanceof Error ? error.message : "Unknown error");
        return null;
    }
}

export async function getSingleExperienceAction(id: string): Promise<ExperienceType | null> {
    let experience: ExperienceType | null = null;

    try {
        validateObjectId(id);
        const raw = await prisma.experience.findUnique({
            where: {
                id,
            },
        });
        experience = raw ? normalizeExperienceRow(raw) : null;
    } catch (error) {
        console.error("Error fetching experience:", error instanceof Error ? error.message : "Unknown error");
        experience = null;
    }
    if (!experience) {
        redirect('/dashboard/manage-experience');
    }
    return experience;
}


export async function updateExperienceAction(
    id: string,
    values: CreateAndEditExperienceType
): Promise<SaveResult<ExperienceType>> {
    await authenticateAndRedirect();

    try {
        validateObjectId(id);
        const { sanitizeObject } = await import('@/lib/sanitizer');
        const validated = createAndEditExperienceSchema.parse(values);
        const sanitized = await sanitizeObject(validated);

        const raw = await prisma.experience.update({
            where: {
                id,
            },
            data: {
                ...sanitized,
                isPublished: sanitized.isPublished ?? true,
            },
        });
        revalidatePath('/dashboard/manage-experience');
        revalidatePath('/experience');
        return { ok: true, data: normalizeExperienceRow(raw) };
    } catch (error) {
        console.error("Error updating experience:", error instanceof Error ? error.message : "Unknown error");
        return { ok: false, error: toErrorMessage(error) };
    }
}

export async function toggleExperiencePublishAction(
    id: string,
    currentStatus: boolean
): Promise<ExperienceType | null> {
    await authenticateAndRedirect();

    try {
        validateObjectId(id);
        const raw = await prisma.experience.update({
            where: {
                id,
            },
            data: {
                isPublished: !currentStatus,
            },
        });
        revalidatePath('/dashboard/manage-experience');
        revalidatePath('/experience');
        return normalizeExperienceRow(raw);
    } catch (error) {
        console.error("Error toggling experience publish:", error instanceof Error ? error.message : "Unknown error");
        return null;
    }
}

export async function bulkDeleteExperienceAction(ids: string[]): Promise<boolean> {
    await authenticateAndRedirect();

    try {
        validateObjectIds(ids);
        await prisma.experience.deleteMany({
            where: {
                id: { in: ids }
            }
        });
        revalidatePath('/dashboard/manage-experience');
        revalidatePath('/experience');
        return true;
    } catch (error) {
        console.error("Bulk delete error:", error instanceof Error ? error.message : "Unknown error");
        return false;
    }
}

export async function bulkTogglePublishExperienceAction(ids: string[], isPublished: boolean): Promise<boolean> {
    await authenticateAndRedirect();

    try {
        validateObjectIds(ids);
        await prisma.experience.updateMany({
            where: {
                id: { in: ids }
            },
            data: {
                isPublished
            }
        });
        revalidatePath('/dashboard/manage-experience');
        revalidatePath('/experience');
        return true;
    } catch (error) {
        console.error("Bulk toggle publish error:", error instanceof Error ? error.message : "Unknown error");
        return false;
    }
}


// Normalize Prisma row to ExperienceType (convert null workMode -> undefined, ensure dates)
function normalizeExperienceRow(row: any): ExperienceType {
    return {
        ...row,
        workMode: row.workMode ?? undefined,
        learned: Array.isArray(row.learned) ? row.learned : (row.learned ? row.learned : []),
        startDate: row.startDate instanceof Date ? row.startDate : new Date(row.startDate),
        endDate: row.endDate === null ? null : (row.endDate instanceof Date ? row.endDate : new Date(row.endDate)),
    } as ExperienceType;
}