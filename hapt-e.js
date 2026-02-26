// hapt_e.js
export class HAPTEEngine {
    constructor(backendUrl) {
        this.backendUrl = backendUrl;
    }

    // Based on the 'computeHOS' function in your uploaded script.js
    async calculateTabHOS(tab, isActive, currentMode) {
        const now = Date.now();
        const idleTime = (now - tab.lastInteraction) / 1000;

        // PUS (Priority User Score) calculation from your code
        const userIntent = currentMode === "student" ? 3 : (currentMode === "developer" ? 2 : 1);
        const interactionWeight = Math.min(tab.interactionRate || 0, 5);
        const PUS = (3 * userIntent) + (2 * interactionWeight) + (isActive ? 2 : 0);

        // ECS (Energy Consumption Score) calculation from your code
        // Fetch real-time system info from your Flask backend
        try {
            const response = await fetch(`${this.backendUrl}/systeminfo`);
            const sys = await response.json();

            const cpuLoad = parseFloat(sys.cpu) / 20; // Normalizing
            const ramLoad = parseFloat(sys.ram) / 50;

            const ECS = (2 * cpuLoad) + (1 * ramLoad) + (0.5 * idleTime);

            // HOS = PUS - ECS
            return PUS - ECS;
        } catch (e) {
            return 0; // Fallback
        }
    }
}