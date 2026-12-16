import React from "react";
import { AdvancedMarker } from "@vis.gl/react-google-maps";
import type { PublicMapIssue } from "../../types/issue";
import { getIssueStatusPresentation } from "../../utils/issueStatusPresentation";
import { IssueStatusChip } from "../IssueStatusChip";
import type { IssueMapCluster } from "../../utils/mapCoordinates";

export interface IssueMapMarkerProps {
  issue: PublicMapIssue;
  selected: boolean;
  onSelect: (issue: PublicMapIssue) => void;
}

export const IssueMapMarker: React.FC<IssueMapMarkerProps> = React.memo(
  ({ issue, selected, onSelect }) => {
    const presentation = getIssueStatusPresentation(issue.status);

    return (
      <AdvancedMarker
        position={{
          lat: issue.location.coordinates.latitude,
          lng: issue.location.coordinates.longitude,
        }}
        zIndex={selected ? 50 : 1}
        title={`${issue.title} — ${presentation.label}`}
        onClick={(e) => {
          e?.stopPropagation?.();
          onSelect(issue);
        }}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelect(issue);
          }}
          aria-label={`Select issue: ${issue.title}, status ${presentation.label}`}
          aria-pressed={selected}
          className="group relative flex flex-col items-center focus:outline-none cursor-pointer"
        >
          <IssueStatusChip
            status={issue.status}
            variant="marker"
            surface="solid"
            selected={selected}
            shortLabel={true}
            className="group-hover:scale-105"
          />
          <span
            aria-hidden="true"
            className={`-mt-0.5 h-2 w-2 rotate-45 border-r border-b ${
              selected ? "scale-110" : ""
            } ${presentation.solidClasses}`}
          />
        </button>
      </AdvancedMarker>
    );
  }
);

IssueMapMarker.displayName = "IssueMapMarker";

export interface IssueClusterMarkerProps {
  cluster: IssueMapCluster;
  onZoomCluster: (cluster: IssueMapCluster) => void;
}

export const IssueClusterMarker: React.FC<IssueClusterMarkerProps> = React.memo(
  ({ cluster, onZoomCluster }) => {
    const count = cluster.issues.length;

    return (
      <AdvancedMarker
        position={{
          lat: cluster.latitude,
          lng: cluster.longitude,
        }}
        zIndex={10}
        title={`${count} public civic issues in this area. Click to zoom in.`}
        onClick={(e) => {
          e?.stopPropagation?.();
          onZoomCluster(cluster);
        }}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onZoomCluster(cluster);
          }}
          aria-label={`Cluster of ${count} public issues. Click to zoom in.`}
          className="flex h-9 min-w-9 items-center justify-center rounded-full border-2 border-white bg-slate-900 px-2.5 text-xs font-bold text-white shadow-lg transition-transform hover:scale-110 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-400 cursor-pointer"
        >
          {count}
        </button>
      </AdvancedMarker>
    );
  }
);

IssueClusterMarker.displayName = "IssueClusterMarker";
