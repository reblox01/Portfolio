"use client";
import Link from "next/link";
import * as React from "react";
import { BulkActionsToolbar } from "../_components/bulk-actions-toolbar";
import { bulkDeleteCertificationsAction, bulkTogglePublishCertificationsAction, getAllCertificationsAction, reorderCertificationsAction } from "@/actions/certification.actions";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table";
import { columns } from "./columns";
import { Button } from "@/components/ui/button";
import { ColumnDef } from "@tanstack/react-table";
import { CertificateType } from "@/lib/types/certification-types";

import { SortControl } from "@/components/dashboard/sort-control";

export default function ManageCertificationsPage() {
  const [certifications, setCertifications] = React.useState<CertificateType[]>([]);
  const [sortType, setSortType] = React.useState<string>("newest");
  const [isLoading, setIsLoading] = React.useState(true);
  // Last server-confirmed order, for rolling back an optimistic drag.
  const confirmedOrderRef = React.useRef<CertificateType[]>([]);

  const refreshData = React.useCallback(async (showLoading = false) => {
    if (showLoading) setIsLoading(true);
    const res = await getAllCertificationsAction();
    setCertifications(res.certifications || []);
    confirmedOrderRef.current = res.certifications || [];
    setSortType(res.sortType || "newest");
    setIsLoading(false);
  }, []);

  React.useEffect(() => {
    refreshData(true);
  }, [refreshData]);

  const handleBulkDelete = async (ids: string[]) => {
    const success = await bulkDeleteCertificationsAction(ids);
    if (success) {
      // One list reload is enough; router.refresh() on top of it was a
      // second, redundant round trip after every bulk action.
      refreshData();
    }
  };

  const handleBulkPublish = async (ids: string[], publish: boolean) => {
    const success = await bulkTogglePublishCertificationsAction(ids, publish);
    if (success) {
      refreshData();
    }
  };

  const handleReorder = async (newOrder: CertificateType[]) => {
    // Optimistic UI, but keep the last confirmed order so a failed save
    // can roll back instead of leaving a fake order on screen.
    const previousOrder = confirmedOrderRef.current;
    const previousSortType = sortType;
    setCertifications(newOrder);
    setSortType('custom');
    const items = newOrder.map((item, index) => ({
      id: item.id,
      displayOrder: index
    }));
    // ONE request per drop. The reorder action itself now flips the sort
    // setting to custom inside the same transaction, so there is no
    // second server-action call (which used to revalidate 11 paths).
    let ok = false;
    try {
      ok = await reorderCertificationsAction(items);
    } catch {
      ok = false;
    }
    if (!ok) {
      setCertifications(previousOrder);
      setSortType(previousSortType);
      toast.error("Could not save the new order, please try again");
      return;
    }
    confirmedOrderRef.current = newOrder;
    // Single reload to confirm the saved order from the server.
    refreshData();
  };

  if (isLoading) {
    return (
      <div className="flex-1 space-y-4 p-4 md:p-8 pt-6">
        <div className="flex items-center justify-between space-y-2">
          <div className="h-8 w-56 bg-primary/10 animate-pulse rounded-md" />
          <div className="flex items-center space-x-2">
            <div className="h-10 w-32 bg-primary/10 animate-pulse rounded-md" />
            <div className="h-10 w-48 bg-primary/10 animate-pulse rounded-md" />
          </div>
        </div>
        <div className="rounded-md border">
          <div className="flex items-center gap-4 px-4 py-3 border-b bg-muted/50">
            <div className="h-4 w-4 bg-primary/10 animate-pulse rounded" />
            <div className="h-4 w-24 bg-primary/10 animate-pulse rounded" />
            <div className="h-4 w-32 flex-1 bg-primary/10 animate-pulse rounded" />
            <div className="h-4 w-24 bg-primary/10 animate-pulse rounded" />
          </div>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 px-4 py-4 border-b last:border-0">
              <div className="h-4 w-4 bg-primary/10 animate-pulse rounded" />
              <div className="h-12 w-12 bg-primary/10 animate-pulse rounded-md" />
              <div className="flex-1 space-y-1">
                <div className="h-4 w-48 bg-primary/10 animate-pulse rounded" />
                <div className="h-3 w-32 bg-primary/10 animate-pulse rounded" />
              </div>
              <div className="h-4 w-24 bg-primary/10 animate-pulse rounded" />
              <div className="flex gap-2">
                <div className="h-8 w-8 bg-primary/10 animate-pulse rounded" />
                <div className="h-8 w-8 bg-primary/10 animate-pulse rounded" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 space-y-4 p-4 md:p-8 pt-6">
      <div className="flex items-center justify-between space-y-2">
        <h2 className="text-2xl font-bold tracking-tight">Manage Certifications</h2>
        <div className="flex items-center space-x-2">
          <SortControl
            contentType="certification"
            currentSort={sortType}
            onSortComplete={refreshData}
          />
          <Button asChild>
            <Link href="/dashboard/manage-certifications/new">Add new certifications</Link>
          </Button>
        </div>
      </div>
      <DataTable
        columns={columns as any}
        data={certifications}
        onReorder={handleReorder}
        meta={{ refreshData }}
        bulkActions={(selectedIds) => (
          <BulkActionsToolbar
            selectedIds={selectedIds}
            onDelete={handleBulkDelete}
            onPublish={handleBulkPublish}
          />
        )}
      />
    </div>
  );
}
