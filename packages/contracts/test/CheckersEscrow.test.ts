import { expect } from "chai";
import { ethers } from "hardhat";
import { CheckersEscrow, IERC20 } from "../typechain-types";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";

describe("CheckersEscrow", function () {
  let escrow: CheckersEscrow;
  let usdc: IERC20;
  let owner: HardhatEthersSigner;
  let player1: HardhatEthersSigner;
  let player2: HardhatEthersSigner;
  let feeRecipient: HardhatEthersSigner;
  let authorizedSigner: HardhatEthersSigner;
  let unauthorized: HardhatEthersSigner;

  const INITIAL_BALANCE = ethers.parseUnits("1000", 6); // 1000 USDC
  const STAKE_AMOUNT = ethers.parseUnits("10", 6); // 10 USDC
  const RULE_SET = ethers.id("american");

  beforeEach(async function () {
    // Get signers
    [owner, player1, player2, feeRecipient, authorizedSigner, unauthorized] =
      await ethers.getSigners();

    // Deploy mock USDC token
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    const mockUsdc = await MockERC20.deploy("USD Coin", "USDC", 6);
    await mockUsdc.waitForDeployment();
    usdc = mockUsdc as unknown as IERC20;

    // Mint USDC to players
    await mockUsdc.mint(player1.address, INITIAL_BALANCE);
    await mockUsdc.mint(player2.address, INITIAL_BALANCE);

    // Deploy CheckersEscrow
    const CheckersEscrow = await ethers.getContractFactory("CheckersEscrow");
    escrow = await CheckersEscrow.deploy(
      await usdc.getAddress(),
      feeRecipient.address,
      authorizedSigner.address,
    );
    await escrow.waitForDeployment();

    // Approve escrow to spend USDC
    await usdc
      .connect(player1)
      .approve(await escrow.getAddress(), ethers.MaxUint256);
    await usdc
      .connect(player2)
      .approve(await escrow.getAddress(), ethers.MaxUint256);
  });

  describe("Deployment", function () {
    it("Should set correct USDC address", async function () {
      expect(await escrow.usdc()).to.equal(await usdc.getAddress());
    });

    it("Should set correct fee recipient", async function () {
      expect(await escrow.feeRecipient()).to.equal(feeRecipient.address);
    });

    it("Should set correct authorized signer", async function () {
      expect(await escrow.authorizedSigner()).to.equal(
        authorizedSigner.address,
      );
    });

    it("Should set correct fee basis points", async function () {
      expect(await escrow.FEE_BASIS_POINTS()).to.equal(50); // 0.5%
    });
  });

  describe("createGame", function () {
    it("Should create a game successfully", async function () {
      const tx = await escrow
        .connect(player1)
        .createGame(STAKE_AMOUNT, RULE_SET);
      const receipt = await tx.wait();

      // Check event
      const event = receipt?.logs.find(
        (log: any) => escrow.interface.parseLog(log)?.name === "GameCreated",
      );
      expect(event).to.not.be.undefined;

      // Check game data
      const game = await escrow.getGame(1);
      expect(game.player1).to.equal(player1.address);
      expect(game.stake).to.equal(STAKE_AMOUNT);
      expect(game.ruleSet).to.equal(RULE_SET);
      expect(game.status).to.equal(0); // WAITING
    });

    it("Should transfer stake from player1", async function () {
      const balanceBefore = await usdc.balanceOf(player1.address);
      await escrow.connect(player1).createGame(STAKE_AMOUNT, RULE_SET);
      const balanceAfter = await usdc.balanceOf(player1.address);

      expect(balanceBefore - balanceAfter).to.equal(STAKE_AMOUNT);
    });

    it("Should increment game ID counter", async function () {
      await escrow.connect(player1).createGame(STAKE_AMOUNT, RULE_SET);
      expect(await escrow.getCurrentGameId()).to.equal(1);

      await escrow.connect(player2).createGame(STAKE_AMOUNT, RULE_SET);
      expect(await escrow.getCurrentGameId()).to.equal(2);
    });

    it("Should revert if stake is zero", async function () {
      await expect(
        escrow.connect(player1).createGame(0, RULE_SET),
      ).to.be.revertedWithCustomError(escrow, "InvalidStake");
    });
  });

  describe("joinGame", function () {
    beforeEach(async function () {
      await escrow.connect(player1).createGame(STAKE_AMOUNT, RULE_SET);
    });

    it("Should join a game successfully", async function () {
      const tx = await escrow.connect(player2).joinGame(1);
      const receipt = await tx.wait();

      // Check event
      const event = receipt?.logs.find(
        (log: any) => escrow.interface.parseLog(log)?.name === "GameJoined",
      );
      expect(event).to.not.be.undefined;

      // Check game data
      const game = await escrow.getGame(1);
      expect(game.player2).to.equal(player2.address);
      expect(game.status).to.equal(1); // ACTIVE
    });

    it("Should transfer stake from player2", async function () {
      const balanceBefore = await usdc.balanceOf(player2.address);
      await escrow.connect(player2).joinGame(1);
      const balanceAfter = await usdc.balanceOf(player2.address);

      expect(balanceBefore - balanceAfter).to.equal(STAKE_AMOUNT);
    });

    it("Should revert if game doesn't exist", async function () {
      await expect(
        escrow.connect(player2).joinGame(999),
      ).to.be.revertedWithCustomError(escrow, "GameNotFound");
    });

    it("Should revert if game is not waiting", async function () {
      await escrow.connect(player2).joinGame(1);
      await expect(
        escrow.connect(unauthorized).joinGame(1),
      ).to.be.revertedWithCustomError(escrow, "GameNotWaiting");
    });

    it("Should revert if player1 tries to join own game", async function () {
      await expect(
        escrow.connect(player1).joinGame(1),
      ).to.be.revertedWithCustomError(escrow, "AlreadyJoined");
    });
  });

  describe("reportWinner", function () {
    let gameId: number;

    beforeEach(async function () {
      await escrow.connect(player1).createGame(STAKE_AMOUNT, RULE_SET);
      await escrow.connect(player2).joinGame(1);
      gameId = 1;
    });

    async function getWinnerSignature(
      gameId: number,
      winner: string,
    ): Promise<string> {
      const messageHash = ethers.solidityPackedKeccak256(
        ["uint256", "address"],
        [gameId, winner],
      );
      return await authorizedSigner.signMessage(ethers.getBytes(messageHash));
    }

    it("Should report winner and distribute funds correctly", async function () {
      const signature = await getWinnerSignature(gameId, player1.address);

      const balanceBefore = await usdc.balanceOf(player1.address);
      await escrow
        .connect(player1)
        .reportWinner(gameId, player1.address, signature);
      const balanceAfter = await usdc.balanceOf(player1.address);

      // Calculate expected payout (99.5% of total stake)
      const totalStake = STAKE_AMOUNT * 2n;
      const fee = (totalStake * 50n) / 10000n;
      const expectedPayout = totalStake - fee;

      expect(balanceAfter - balanceBefore).to.equal(expectedPayout);

      // Check game status
      const game = await escrow.getGame(gameId);
      expect(game.winner).to.equal(player1.address);
      expect(game.status).to.equal(2); // COMPLETED
    });

    it("Should accept player2 as winner", async function () {
      const signature = await getWinnerSignature(gameId, player2.address);

      const balanceBefore = await usdc.balanceOf(player2.address);
      await escrow
        .connect(player2)
        .reportWinner(gameId, player2.address, signature);
      const balanceAfter = await usdc.balanceOf(player2.address);

      const totalStake = STAKE_AMOUNT * 2n;
      const fee = (totalStake * 50n) / 10000n;
      const expectedPayout = totalStake - fee;

      expect(balanceAfter - balanceBefore).to.equal(expectedPayout);
    });

    it("Should revert with invalid signature", async function () {
      const signature = await unauthorized.signMessage("invalid");

      await expect(
        escrow
          .connect(player1)
          .reportWinner(gameId, player1.address, signature),
      ).to.be.revertedWithCustomError(escrow, "InvalidSignature");
    });

    it("Should revert if signature already used", async function () {
      const signature = await getWinnerSignature(gameId, player1.address);

      await escrow
        .connect(player1)
        .reportWinner(gameId, player1.address, signature);

      // Try to use the same signature again
      await expect(
        escrow
          .connect(player1)
          .reportWinner(gameId, player1.address, signature),
      ).to.be.revertedWithCustomError(escrow, "GameNotActive");
    });

    it("Should revert if winner is not a player", async function () {
      const signature = await getWinnerSignature(gameId, unauthorized.address);

      await expect(
        escrow
          .connect(unauthorized)
          .reportWinner(gameId, unauthorized.address, signature),
      ).to.be.revertedWithCustomError(escrow, "Unauthorized");
    });

    it("Should revert if game is not active", async function () {
      await escrow.connect(player1).createGame(STAKE_AMOUNT, RULE_SET);
      const newGameId = 2;
      const signature = await getWinnerSignature(newGameId, player1.address);

      await expect(
        escrow
          .connect(player1)
          .reportWinner(newGameId, player1.address, signature),
      ).to.be.revertedWithCustomError(escrow, "GameNotActive");
    });
  });

  describe("cancelGame", function () {
    beforeEach(async function () {
      await escrow.connect(player1).createGame(STAKE_AMOUNT, RULE_SET);
    });

    it("Should cancel game and refund player1", async function () {
      const balanceBefore = await usdc.balanceOf(player1.address);
      await escrow.connect(player1).cancelGame(1);
      const balanceAfter = await usdc.balanceOf(player1.address);

      expect(balanceAfter - balanceBefore).to.equal(STAKE_AMOUNT);

      // Check game status
      const game = await escrow.getGame(1);
      expect(game.status).to.equal(3); // CANCELLED
    });

    it("Should emit GameCancelled event", async function () {
      await expect(escrow.connect(player1).cancelGame(1))
        .to.emit(escrow, "GameCancelled")
        .withArgs(1, player1.address);
    });

    it("Should revert if not player1", async function () {
      await expect(
        escrow.connect(player2).cancelGame(1),
      ).to.be.revertedWithCustomError(escrow, "Unauthorized");
    });

    it("Should revert if game already active", async function () {
      await escrow.connect(player2).joinGame(1);
      await expect(
        escrow.connect(player1).cancelGame(1),
      ).to.be.revertedWithCustomError(escrow, "GameNotWaiting");
    });
  });

  describe("withdrawFees", function () {
    it("Should withdraw fees to fee recipient", async function () {
      // Play a complete game to generate fees
      await escrow.connect(player1).createGame(STAKE_AMOUNT, RULE_SET);
      await escrow.connect(player2).joinGame(1);

      const messageHash = ethers.solidityPackedKeccak256(
        ["uint256", "address"],
        [1, player1.address],
      );
      const signature = await authorizedSigner.signMessage(
        ethers.getBytes(messageHash),
      );
      await escrow.connect(player1).reportWinner(1, player1.address, signature);

      // Calculate expected fees
      const totalStake = STAKE_AMOUNT * 2n;
      const expectedFee = (totalStake * 50n) / 10000n;

      const balanceBefore = await usdc.balanceOf(feeRecipient.address);
      await escrow.connect(owner).withdrawFees();
      const balanceAfter = await usdc.balanceOf(feeRecipient.address);

      expect(balanceAfter - balanceBefore).to.equal(expectedFee);
    });

    it("Should revert if not owner", async function () {
      await expect(
        escrow.connect(player1).withdrawFees(),
      ).to.be.revertedWithCustomError(escrow, "OwnableUnauthorizedAccount");
    });
  });

  describe("Admin functions", function () {
    it("Should update fee recipient", async function () {
      const newFeeRecipient = unauthorized.address;
      await escrow.connect(owner).setFeeRecipient(newFeeRecipient);
      expect(await escrow.feeRecipient()).to.equal(newFeeRecipient);
    });

    it("Should update authorized signer", async function () {
      const newSigner = unauthorized.address;
      await escrow.connect(owner).setAuthorizedSigner(newSigner);
      expect(await escrow.authorizedSigner()).to.equal(newSigner);
    });

    it("Should revert if non-owner tries to update settings", async function () {
      await expect(
        escrow.connect(player1).setFeeRecipient(unauthorized.address),
      ).to.be.revertedWithCustomError(escrow, "OwnableUnauthorizedAccount");

      await expect(
        escrow.connect(player1).setAuthorizedSigner(unauthorized.address),
      ).to.be.revertedWithCustomError(escrow, "OwnableUnauthorizedAccount");
    });
  });
});
