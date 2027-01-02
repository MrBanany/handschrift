/** Computing time of this test file's process in ms. Unlike the clock it stands still while other programs have the processor, so a limit on it means slow code, not a busy PC. */
export const cpu = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1000; };
