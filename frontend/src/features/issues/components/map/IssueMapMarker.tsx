import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import L from "leaflet";
import { Marker, useMap } from "react-leaflet";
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
    const map = useMap();
    const presentation = getIssueStatusPresentation(issue.status);
    const [portalEl] = useState<HTMLDivElement>(() =>
      document.createElement("div")
    );

    useEffect(() => {
      L.DomEvent.disableClickPropagation(portalEl);
    }, [portalEl]);

    const icon = useMemo(
      () =>
        L.divIcon({
          html: portalEl,
          className: "janfix-leaflet-marker-wrapper",
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        }),
      [portalEl]
    );

    const position = useMemo<[number, number]>(
      () => [
        issue.location.coordinates.latitude,
        issue.location.coordinates.longitude,
      ],
      [
        issue.location.coordinates.latitude,
        issue.location.coordinates.longitude,
      ]
    );

    return (
      <>
        <Marker
          position={position}
          icon={icon}
          zIndexOffset={selected ? 500 : 10}
          title={`${issue.title} — ${presentation.label}`}
          keyboard={false}
        />
        {createPortal(
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              e.nativeEvent.stopPropagation();
              onSelect(issue);
            }}
            onFocus={() => {
              map.panTo(position, { animate: true });
            }}
            aria-label={`Select issue: ${issue.title}, status ${presentation.label}`}
            aria-pressed={selected}
            className="group relative flex -translate-x-1/2 -translate-y-full flex-col items-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 cursor-pointer touch-manipulation"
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
          </button>,
          portalEl
        )}
      </>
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
    const map = useMap();
    const count = cluster.issues.length;
    const [portalEl] = useState<HTMLDivElement>(() =>
      document.createElement("div")
    );

    useEffect(() => {
      L.DomEvent.disableClickPropagation(portalEl);
    }, [portalEl]);

    const icon = useMemo(
      () =>
        L.divIcon({
          html: portalEl,
          className: "janfix-leaflet-marker-wrapper",
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        }),
      [portalEl]
    );

    const position = useMemo<[number, number]>(
      () => [cluster.latitude, cluster.longitude],
      [cluster.latitude, cluster.longitude]
    );

    return (
      <>
        <Marker
          position={position}
          icon={icon}
          zIndexOffset={100}
          title={`${count} public civic issues in this area. Click to zoom in.`}
          keyboard={false}
        />
        {createPortal(
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              e.nativeEvent.stopPropagation();
              onZoomCluster(cluster);
            }}
            onFocus={() => {
              map.panTo(position, { animate: true });
            }}
            aria-label={`Cluster of ${count} public issues. Click to zoom in.`}
            className="flex h-9 min-w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-slate-900 px-2.5 text-xs font-bold text-white shadow-lg transition-transform hover:scale-110 hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 cursor-pointer touch-manipulation"
          >
            {count}
          </button>,
          portalEl
        )}
      </>
    );
  }
);

IssueClusterMarker.displayName = "IssueClusterMarker";
