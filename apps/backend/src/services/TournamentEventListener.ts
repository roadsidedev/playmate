import { createPublicClient, http, parseAbiItem } from "viem";
import { baseSepolia } from "viem/chains";
import { createLogger } from "../utils/logger";
import { TournamentManagerService } from "./TournamentManagerService";

const logger = createLogger("TournamentEventListener");

const TOURNAMENT_FACTORY_ADDRESS = process.env.TOURNAMENT_FACTORY_ADDRESS as `0x${string}`;

export class TournamentEventListener {
    private publicClient: any;
    private tournamentManager: TournamentManagerService | null = null;
    private isRunning: boolean = false;

    constructor() {
        const rpcUrl = process.env.RPC_URL;
        if (!rpcUrl || !TOURNAMENT_FACTORY_ADDRESS) {
            logger.warn("Missing RPC_URL or TOURNAMENT_FACTORY_ADDRESS, Event Listener disabled");
            return;
        }

        this.publicClient = createPublicClient({
            chain: baseSepolia,
            transport: http(rpcUrl),
        });

        this.tournamentManager = new TournamentManagerService();
    }

    async start() {
        if (this.isRunning || !this.publicClient) return;
        this.isRunning = true;

        logger.info("Starting Tournament Event Listener...");

        // Listen for TournamentCreated events
        this.publicClient.watchEvent({
            address: TOURNAMENT_FACTORY_ADDRESS,
            event: parseAbiItem('event TournamentCreated(uint256 indexed tournamentId, address indexed tournamentAddress, address indexed vaultAddress, uint8 tournamentType, address creator)'),
            onLogs: async (logs: any[]) => {
                for (const log of logs) {
                    await this.handleTournamentCreated(log);
                }
            },
            onError: (error: any) => {
                logger.error("Error watching TournamentCreated events:", error);
            }
        });
    }

    private async handleTournamentCreated(log: any) {
        try {
            if (!this.tournamentManager) {
                logger.warn("TournamentManager not initialized, skipping sync");
                return;
            }
            const { tournamentId, tournamentAddress, vaultAddress, tournamentType, creator } = log.args;
            logger.info(`Detected new tournament: ID=${tournamentId}, Addr=${tournamentAddress}`);

            await this.tournamentManager.syncTournamentFromChain(
                tournamentId,
                tournamentAddress,
                creator,
                tournamentType
            );
        } catch (error) {
            logger.error("Error handling TournamentCreated event:", error);
        }
    }
}
