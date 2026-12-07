import type { ReactNode } from "react";

import MainNavbar from "../components/layout/MainNavbar";

import MainFooter from "../components/layout/MainFooter";

interface MainLayoutProps {

    children: ReactNode;

}

function MainLayout({
    children,
}: MainLayoutProps) {

    return (

        <div className="
            flex
            min-h-screen
            flex-col
            bg-slate-50
            text-slate-900
        ">

            <MainNavbar />

            <main className="flex-1 min-w-0">
                {children}
            </main>

            <MainFooter />

        </div>
    );
}

export default MainLayout;