import React from "react";
import ViscadiaLogo from "../../assets/ViscadiaLogo.png";
import DaiichiLogo from "../../assets/1200px-Daiichi-sankyo_logomark.png";
import flowBlack from "../../assets/flowBlack.svg";
import "../../styles/WelcomeCentered.css";

export default function Welcome({
	name = "",
	title = "",
	organization = "",
	avatar,
	logo,
}) {
	// Debug logging
	React.useEffect(() => {
		console.log('[Welcome Component] Props received:', { name, title, organization, avatar });
	}, [name, title, organization, avatar]);

	const orgName = String(organization || "").toLowerCase();
	const resolvedLogo = orgName.includes("daiichi") ? DaiichiLogo : ViscadiaLogo;
	const orgLogo = logo ?? resolvedLogo;
	const orgText = String(organization || "").trim();
	const titleText = String(title || "").trim();

	// Combine title and organization
	const combinedTitle = orgText && !titleText.toLowerCase().includes(orgText.toLowerCase())
		? `${titleText}${titleText ? ", " : ""}${orgText}`
		: titleText;

	// Capitalize each word in the name
	const capitalizedName = String(name || "")
		.split(' ')
		.map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
		.join(' ');

	// Get initials for fallback
	const initials = String(name || "")
		.split(' ')
		.map(n => n[0])
		.join('')
		.toUpperCase()
		.substring(0, 2) || "NI";

	return (
		<div className="welcome card-surface welcome--centered">
			{/* Background flowing lines */}
			<div className="welcome__bg-flow">
				<img src={flowBlack} alt="" className="welcome__bg-flow-img" />
			</div>

			{/* Logo in top right */}
			<div className="welcome__logo-corner">
				<img src={orgLogo} alt={organization || "Organization"} />
			</div>

			{/* Circular profile photo */}
			<div className="welcome__photo--circle">
				{avatar ? (
					<img src={avatar} alt="Profile" />
				) : (
					<div className="welcome__photo--initials">
						{initials}
					</div>
				)}
			</div>

			{/* Welcome text */}
			<div className="welcome__greeting">
				<span className="welcome__greeting-light">Welcome,</span>
				<span className="welcome__greeting-name">{capitalizedName || "User"}</span>
			</div>

			{/* Divider line */}
			<div className="welcome__divider-line"></div>

			{/* Title and organization */}
			{combinedTitle && (
				<div className="welcome__role">
					{combinedTitle}
				</div>
			)}
		</div>
	);
}
