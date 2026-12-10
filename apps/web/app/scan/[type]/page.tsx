import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { scanTypes, type ScanType } from "@scamshield/shared-types";
import { scanners } from "../../catalog";
import { Shell } from "../../ui";
import { ScannerForm } from "../scanner-form";
type Props = { params: Promise<{ type: string }> };
export const dynamicParams = false;
export function generateStaticParams() {
  return scanTypes.map((type) => ({ type }));
}
function getType(type: string): ScanType {
  const match = scanTypes.find((value) => value === type);
  if (!match) notFound();
  return match;
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: scanners[getType((await params).type)].title };
}
export default async function ScannerPage({ params }: Props) {
  const type = getType((await params).type);
  const { title, icon: Icon, description } = scanners[type];
  return (
    <Shell active={type}>
      <Link className="back" href="/dashboard">
        <ArrowLeft size={16} aria-hidden="true" />
        Dashboard
      </Link>
      <span className="tile scanner-icon">
        <Icon size={23} aria-hidden="true" />
      </span>
      <h1>{title}</h1>
      <p className="intro">{description}</p>
      <ScannerForm type={type} />
    </Shell>
  );
}
